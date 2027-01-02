import {
  CONTENT_VERSIONS_KEPT,
  contentTypeToParam,
  draftFieldsSchemaFor,
  findMediaRefs,
  HOME_SLUG,
  TITLE_LIMITS,
  typeProblems,
  TRASH_RETENTION_DAYS,
  isReservedRedirectSource,
  isReservedSlug,
  proposeSlug,
  publicPath,
  type ContentType,
  type CreateContentInput,
  type ListContentQuery,
  type PublicListQuery,
  type RedirectInput,
  type UpdateContentInput,
} from "@app/shared";
import type { ContentState, Prisma } from "../../generated/prisma/client.js";
import type { Clock } from "../../lib/clock.js";
import { AppError, notFoundError } from "../../lib/errors.js";
import type { AuditService } from "../audit/service.js";
import type { ContentRepository, Db, ItemWithLive } from "./repository.js";
import { publicFields } from "./public-fields.js";
import { publishProblems, type MediaStatus } from "./rules.js";

export interface Actor {
  id: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface ContentView {
  id: string;
  type: ContentType;
  title: string;
  slug: string;
  state: ContentState;
  /** The working copy: what the editor shows. */
  content: unknown;
  revision: number;
  scheduledFor: Date | null;
  publishedAt: Date | null;
  trashedAt: Date | null;
  /** The locked Home page (FR-HOM-10). */
  system: boolean;
  /** Where the live copy is shown, if it has a page of its own. */
  publicPath: string | null;
  /** True when the working copy differs from what visitors see (FR-CNT-02). */
  hasDraftChanges: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface PublicContent {
  type: ContentType;
  title: string;
  slug: string;
  content: unknown;
  publishedAt: Date | null;
  path: string | null;
}

interface Deps {
  repo: ContentRepository;
  audit: AuditService;
  clock: Clock;
  /** Called with the cache tags that changed, after the change is committed (NFR-PER-07). */
  afterCommit?: (tags: string[]) => void;
  /** Looks up library items named in content (FR-MED-07); injected so this module stays apart from media. */
  mediaStatus?: (ids: string[]) => Promise<MediaStatus>;
}

/** Same JSON, regardless of key order. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
      a < b ? -1 : a > b ? 1 : 0,
    );
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/** Cache tags to refresh for an item (web CLAUDE.md: content, content:{type}, content:{type}:{slug}). */
export function contentTags(type: ContentType, ...slugs: (string | null | undefined)[]): string[] {
  const param = contentTypeToParam(type);
  const tags = ["content", `content:${param}`];
  for (const slug of new Set(slugs.filter(Boolean))) tags.push(`content:${param}:${slug}`);
  return tags;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

export class ContentService {
  constructor(private readonly deps: Deps) {}

  private get repo() {
    return this.deps.repo;
  }

  // ---------- reading ----------

  async get(id: string): Promise<ContentView> {
    return this.toView(await this.mustFind(this.repo.client, id));
  }

  async list(query: ListContentQuery): Promise<ContentView[]> {
    const items = await this.repo.list(this.repo.client, query);
    return items.map((item) => this.toView(item));
  }

  /** The slug a new title would get, made unique among items of the same type (FR-PGM-08). */
  async proposeUniqueSlug(type: ContentType, title: string): Promise<string> {
    return this.uniqueSlug(this.repo.client, type, proposeSlug(title));
  }

  async versions(id: string) {
    await this.mustFind(this.repo.client, id);
    return this.repo.versions(this.repo.client, id);
  }

  // ---------- writing ----------

  async create(actor: Actor, input: CreateContentInput): Promise<ContentView> {
    return this.write(async (tx) => {
      this.assertTitleLength(input.type, input.title);
      const content = this.parseFields(input.type, false, input.content);
      const slug = input.slug ?? (await this.uniqueSlug(tx, input.type, proposeSlug(input.title)));
      this.assertSlugAllowed(input.type, slug);
      const item = await this.repo.insert(tx, {
        type: input.type,
        title: input.title,
        slug,
        draft: content as Prisma.InputJsonValue,
      });
      await this.audit(tx, actor, "content.created", item.id, { type: item.type });
      return { value: this.toView(item), tags: [] };
    });
  }

  async update(actor: Actor, id: string, input: UpdateContentInput): Promise<ContentView> {
    return this.write(async (tx) => {
      const item = await this.mustFind(tx, id);
      this.assertNotTrashed(item);
      this.assertRevision(item, input.revision);
      if (input.slug !== undefined) {
        if (item.system && input.slug !== item.slug) throw this.homeLocked();
        this.assertSlugAllowed(item.type, input.slug);
      }
      if (input.title !== undefined) this.assertTitleLength(item.type, input.title);

      const title = input.title ?? item.title;
      const slug = input.slug ?? item.slug;
      const content =
        input.content !== undefined
          ? this.parseFields(item.type, item.system, input.content)
          : item.draft;
      // FR-TSM-04: taking permission back takes the testimonial off the site at once, in the same
      // step, whichever way the change arrives.
      const withdrawn =
        item.type === "TESTIMONIAL" &&
        asRecord(item.draft)["permission"] === true &&
        asRecord(content)["permission"] === false;
      const wasLive = withdrawn && item.state === "PUBLISHED";
      await this.save(tx, item, input.revision, {
        title,
        slug,
        draft: content as Prisma.InputJsonValue,
        ...(withdrawn && (item.state === "PUBLISHED" || item.state === "SCHEDULED")
          ? { state: item.state === "PUBLISHED" ? "UNPUBLISHED" : "DRAFT", scheduledFor: null }
          : {}),
      });
      if (withdrawn) await this.audit(tx, actor, "content.permission_withdrawn", id);
      // Autosave only moves the working copy; an explicit save also keeps a version (FR-CNT-06/08).
      if (input.source === "save") {
        await this.snapshot(tx, item.id, { title, slug, content }, actor.id, "save");
      }
      return {
        value: await this.view(tx, id),
        tags: wasLive ? contentTags(item.type, item.publishedSlug) : [],
      };
    });
  }

  async publish(actor: Actor, id: string, revision: number): Promise<ContentView> {
    return this.write(async (tx) => {
      const item = await this.mustFind(tx, id);
      this.assertNotTrashed(item);
      this.assertRevision(item, revision);
      await this.assertPublishable(item);
      const tags = await this.goLive(tx, item, actor.id, "content.published", actor);
      return { value: await this.view(tx, id), tags };
    });
  }

  /** Chooses a time for publication (FR-CNT-04). The scheduler publishes it when due. */
  async schedule(
    actor: Actor,
    id: string,
    revision: number,
    scheduledFor: Date,
  ): Promise<ContentView> {
    return this.write(async (tx) => {
      const item = await this.mustFind(tx, id);
      this.assertRevision(item, revision);
      if (item.state !== "DRAFT" && item.state !== "UNPUBLISHED" && item.state !== "SCHEDULED") {
        throw this.wrongState(item.state, "scheduled");
      }
      await this.assertPublishable(item);
      if (scheduledFor.getTime() <= this.deps.clock.now().getTime()) {
        throw new AppError(422, "schedule_in_past", "Choose a time that has not passed yet.");
      }
      await this.save(tx, item, revision, { state: "SCHEDULED", scheduledFor });
      await this.audit(tx, actor, "content.scheduled", id, {
        scheduledFor: scheduledFor.toISOString(),
      });
      return { value: await this.view(tx, id), tags: [] };
    });
  }

  async unschedule(actor: Actor, id: string, revision: number): Promise<ContentView> {
    return this.write(async (tx) => {
      const item = await this.mustFind(tx, id);
      this.assertRevision(item, revision);
      if (item.state !== "SCHEDULED") throw this.wrongState(item.state, "unscheduled");
      await this.save(tx, item, revision, { state: "DRAFT", scheduledFor: null });
      await this.audit(tx, actor, "content.unscheduled", id);
      return { value: await this.view(tx, id), tags: [] };
    });
  }

  async unpublish(actor: Actor, id: string, revision: number): Promise<ContentView> {
    return this.write(async (tx) => {
      const item = await this.mustFind(tx, id);
      this.assertRevision(item, revision);
      if (item.system) throw this.homeLocked();
      if (item.state !== "PUBLISHED") throw this.wrongState(item.state, "unpublished");
      await this.save(tx, item, revision, { state: "UNPUBLISHED" });
      await this.audit(tx, actor, "content.unpublished", id);
      return { value: await this.view(tx, id), tags: contentTags(item.type, item.publishedSlug) };
    });
  }

  /** Delete means Trash: it can be restored for 30 days (FR-CNT-11, BR-05). */
  async trash(actor: Actor, id: string, revision: number): Promise<ContentView> {
    return this.write(async (tx) => {
      const item = await this.mustFind(tx, id);
      this.assertRevision(item, revision);
      if (item.system) throw this.homeLocked();
      if (item.state === "TRASH") throw this.wrongState(item.state, "moved to Trash");
      const wasLive = item.state === "PUBLISHED";
      await this.save(tx, item, revision, {
        state: "TRASH",
        scheduledFor: null,
        trashedAt: this.deps.clock.now(),
      });
      await this.audit(tx, actor, "content.trashed", id, { from: item.state });
      return {
        value: await this.view(tx, id),
        tags: wasLive ? contentTags(item.type, item.publishedSlug) : [],
      };
    });
  }

  /** Restoring from Trash returns the item to Draft, never straight to the public site. */
  async restoreFromTrash(actor: Actor, id: string, revision: number): Promise<ContentView> {
    return this.write(async (tx) => {
      const item = await this.mustFind(tx, id);
      this.assertRevision(item, revision);
      if (item.state !== "TRASH") throw this.wrongState(item.state, "restored from Trash");
      await this.save(tx, item, revision, { state: "DRAFT", trashedAt: null });
      await this.audit(tx, actor, "content.restored", id);
      return { value: await this.view(tx, id), tags: [] };
    });
  }

  /** Copies an earlier version into the working copy; the live copy is untouched (FR-CNT-07). */
  async restoreVersion(actor: Actor, id: string, number: number, revision: number) {
    return this.write(async (tx) => {
      const item = await this.mustFind(tx, id);
      this.assertNotTrashed(item);
      this.assertRevision(item, revision);
      const version = await this.repo.findVersion(tx, id, number);
      if (!version) throw notFoundError("That version was not found.");
      // The address stays as it is: changing it is a separate, visible step.
      await this.save(tx, item, revision, {
        title: version.title,
        draft: version.content as Prisma.InputJsonValue,
      });
      await this.snapshot(
        tx,
        id,
        { title: version.title, slug: item.slug, content: version.content },
        actor.id,
        "restore",
      );
      await this.audit(tx, actor, "content.version_restored", id, { number });
      return { value: await this.view(tx, id), tags: [] };
    });
  }

  // ---------- the locked Home page (FR-HOM-10) ----------

  /** Makes sure the Home page exists. It is created empty and as a draft: the Owner writes it. */
  async ensureHome(): Promise<ContentView> {
    const existing = await this.repo.findSystem(this.repo.client, HOME_SLUG);
    if (existing) return this.toView(existing);
    try {
      const created = await this.repo.insert(this.repo.client, {
        type: "PAGE",
        title: "Home",
        slug: HOME_SLUG,
        draft: {},
        system: true,
      });
      return this.toView(created);
    } catch (err) {
      // Two starts at once: the other one won.
      const again = await this.repo.findSystem(this.repo.client, HOME_SLUG);
      if (again) return this.toView(again);
      throw err;
    }
  }

  // ---------- order, copies (FR-CNT-12, FR-SVM-01, FR-PRM-01) ----------

  /**
   * Puts every orderable item of a type in the given order. The list must name exactly the items
   * that exist (not in Trash); if someone added or removed one meanwhile, nothing changes and the
   * Owner is asked to reload (FR-CNT-13).
   */
  async reorder(actor: Actor, type: ContentType, ids: string[]): Promise<void> {
    await this.write(async (tx) => {
      const current = await this.repo.orderableIds(tx, type);
      const same = current.length === ids.length && current.every((id) => ids.includes(id));
      if (!same) {
        throw new AppError(
          409,
          "stale_list",
          "The list changed since you opened it. Reload it and try again.",
        );
      }
      await this.repo.setSortOrders(tx, ids);
      await this.audit(tx, actor, "content.reordered", ids[0] ?? "-", { type });
      return { value: undefined, tags: contentTags(type) };
    });
  }

  /** A new draft with the same content and a new address (FR-SVM-01, FR-PRM-01). */
  async duplicate(actor: Actor, id: string): Promise<ContentView> {
    return this.write(async (tx) => {
      const item = await this.mustFind(tx, id);
      if (item.system) throw this.homeLocked();
      this.assertNotTrashed(item);
      const limit = TITLE_LIMITS[item.type];
      const suffix = " (copy)";
      const title = [...item.title].slice(0, limit - suffix.length).join("") + suffix;
      const slug = await this.uniqueSlug(tx, item.type, proposeSlug(title));
      const copy = await this.repo.insert(tx, {
        type: item.type,
        title,
        slug,
        draft: item.draft as Prisma.InputJsonValue,
      });
      await this.audit(tx, actor, "content.duplicated", copy.id, { from: item.id });
      return { value: this.toView(copy), tags: [] };
    });
  }

  /** Other items that mention this one: shown before deleting a service or project (FR-SVM-05). */
  async mentionedBy(id: string) {
    await this.mustFind(this.repo.client, id);
    return this.repo.findMentioning(this.repo.client, id);
  }

  // ---------- categories and tags in project content (FR-PRM-03, FR-PRM-08) ----------

  projectsUsing(field: "categoryIds" | "tagIds", id: string) {
    return this.repo.findProjectsUsing(this.repo.client, field, id);
  }

  /**
   * Replaces one category or tag with another (or removes it) in every project, working copy and
   * live copy alike, inside the caller's transaction. Returns the cache tags to refresh.
   */
  async rewriteTaxonomy(
    tx: Db,
    field: "categoryIds" | "tagIds",
    from: string,
    to: string | null,
  ): Promise<string[]> {
    const rewrite = (content: unknown) => {
      const record = asRecord(content);
      const list = Array.isArray(record[field]) ? (record[field] as string[]) : [];
      if (!list.includes(from)) return null;
      const next = list.flatMap((entry) => (entry === from ? (to ? [to] : []) : [entry]));
      return { ...record, [field]: [...new Set(next)] };
    };
    const rows = await this.repo.findProjectsUsing(tx, field, from);
    let touchedLive = false;
    for (const row of rows) {
      const item = await this.repo.findById(tx, row.id);
      if (!item) continue;
      const draft = rewrite(item.draft);
      if (draft) {
        await this.repo.updateWithRevision(tx, item.id, item.revision, {
          draft: draft as Prisma.InputJsonValue,
        });
      }
      const live = item.publishedVersion ? rewrite(item.publishedVersion.content) : null;
      if (live && item.publishedVersion) {
        await this.repo.updateVersionContent(
          tx,
          item.publishedVersion.id,
          live as Prisma.InputJsonValue,
        );
        touchedLive = true;
      }
    }
    return touchedLive ? contentTags("PROJECT") : [];
  }

  /** Refresh after a change that was made outside this service's own transactions. */
  refresh(tags: string[]) {
    if (tags.length > 0) this.deps.afterCommit?.(tags);
  }

  // ---------- where media is used (FR-MED-09) ----------

  async mediaUsage(mediaId: string) {
    const rows = await this.repo.findReferencing(this.repo.client, mediaId);
    return rows.map((row) => ({
      type: "content" as const,
      id: row.id,
      label: row.title,
      contentType: row.type,
      state: row.state,
    }));
  }

  // ---------- overview (FR-DSH-02) ----------

  /** How many items are in each state, and what is scheduled next. */
  async overview(limit = 10) {
    const counts = await this.repo.countByState(this.repo.client);
    const scheduled = await this.repo.upcomingScheduled(this.repo.client, limit);
    return {
      counts: {
        DRAFT: counts.DRAFT ?? 0,
        SCHEDULED: counts.SCHEDULED ?? 0,
        PUBLISHED: counts.PUBLISHED ?? 0,
        UNPUBLISHED: counts.UNPUBLISHED ?? 0,
        TRASH: counts.TRASH ?? 0,
      },
      scheduled: scheduled.flatMap((item) =>
        item.scheduledFor
          ? [{ id: item.id, type: item.type, title: item.title, scheduledFor: item.scheduledFor }]
          : [],
      ),
    };
  }

  // ---------- jobs ----------

  /**
   * Publishes scheduled items whose time has come (FR-CNT-04). Safe to run twice at once: each item
   * is locked, re-checked, and published in its own transaction. Returns how many went live.
   */
  async publishDue(limit = 50): Promise<number> {
    const now = this.deps.clock.now();
    const ids = await this.repo.dueIds(this.repo.client, now, limit);
    let published = 0;
    for (const id of ids) {
      const done = await this.write(async (tx) => {
        if (!(await this.repo.lockDue(tx, id, now))) return { value: false, tags: [] };
        const item = await this.mustFind(tx, id);
        const problems = await this.problemsFor(item);
        if (Object.keys(problems).length > 0) {
          // It was complete when scheduled but is not now: back to Draft, and say so.
          await this.save(tx, item, item.revision, { state: "DRAFT", scheduledFor: null });
          await this.deps.audit.recordIn(tx, {
            actorId: null,
            action: "content.schedule_failed",
            objectType: "content",
            objectId: id,
            outcome: "failure",
            detail: { fields: Object.keys(problems).join(",") },
          });
          return { value: false, tags: [] };
        }
        const tags = await this.goLive(tx, item, null, "content.published", null);
        return { value: true, tags };
      });
      if (done) published += 1;
    }
    return published;
  }

  /** Removes items that have been in Trash for 30 days or more (FR-CNT-11, BR-05). */
  async purgeTrash(limit = 100): Promise<number> {
    const cutoff = new Date(this.deps.clock.now().getTime() - TRASH_RETENTION_DAYS * 86_400_000);
    const old = await this.repo.trashedBefore(this.repo.client, cutoff, limit);
    let purged = 0;
    for (const item of old) {
      const done = await this.write(async (tx) => {
        const { count } = await this.repo.deleteItem(tx, item.id);
        if (count === 0) return { value: false, tags: [] };
        await this.deps.audit.recordIn(tx, {
          actorId: null,
          action: "content.purged",
          objectType: "content",
          objectId: item.id,
          outcome: "success",
          detail: { type: item.type, slug: item.slug },
        });
        return { value: true, tags: [] };
      });
      if (done) purged += 1;
    }
    return purged;
  }

  // ---------- public reading (BR-01: only what is published) ----------

  async listPublished(
    type: ContentType,
    query: PublicListQuery = { limit: 100, cursor: 0 },
  ): Promise<{ items: PublicContent[]; nextCursor: string | null }> {
    const rows = await this.repo.listPublished(this.repo.client, type, {
      limit: query.limit,
      offset: query.cursor,
      ids: query.ids,
      categoryId: query.categoryId,
      tagId: query.tagId,
      audience: query.audience,
    });
    const page = rows.slice(0, query.limit);
    return {
      items: page.map((item) => this.toPublic(item)).filter((x): x is PublicContent => x !== null),
      nextCursor: rows.length > query.limit ? String(query.cursor + query.limit) : null,
    };
  }

  /** How many live projects use a category or tag (for the public filter list). */
  publishedProjectCount(field: "categoryIds" | "tagIds", id: string) {
    return this.repo.countPublishedProjectsUsing(this.repo.client, field, id);
  }

  async getPublished(type: ContentType, slug: string): Promise<PublicContent> {
    const item = await this.repo.findPublished(this.repo.client, type, slug);
    const publicItem = item ? this.toPublic(item) : null;
    if (!publicItem) throw notFoundError();
    return publicItem;
  }

  // ---------- redirects the Owner maintains (FR-SEO-04) ----------

  async listRedirects() {
    return (await this.repo.listRedirects(this.repo.client)).map((r) => ({
      id: r.id,
      from: r.fromPath,
      to: r.toPath,
      createdAt: r.createdAt,
    }));
  }

  /**
   * Adds from -> to. Refused when `from` is a path the site needs, when a live item already has it,
   * or when it would loop. A target that itself redirects is followed to its end, so there are never
   * chains; redirects that ended at `from` are pointed at the new target.
   */
  async createRedirect(actor: Actor, input: RedirectInput) {
    return this.write(async (tx) => {
      const fieldError = (field: "from" | "to", code: string, message: string) =>
        new AppError(400, "invalid_request", message, { fieldErrors: { [field]: [code] } });
      if (isReservedRedirectSource(input.from))
        throw fieldError("from", "reserved", "That address is one the site needs.");
      if (input.from === input.to)
        throw fieldError("to", "same_address", "An address cannot redirect to itself.");
      if (await this.repo.findRedirect(tx, input.from))
        throw new AppError(409, "already_redirected", "That address already redirects.");
      if (await this.isLivePath(tx, input.from))
        throw new AppError(
          409,
          "address_in_use",
          "A published item uses that address. Change or unpublish it first.",
        );
      let target = input.to;
      for (let hops = 0; hops < 10; hops += 1) {
        if (target === input.from)
          throw new AppError(409, "redirect_loop", "That redirect would lead back to itself.");
        const next = await this.repo.findRedirect(tx, target);
        if (!next) break;
        target = next.toPath;
      }
      if (target === input.from)
        throw new AppError(409, "redirect_loop", "That redirect would lead back to itself.");
      await this.repo.repointRedirects(tx, input.from, target);
      const saved = await this.repo.saveRedirect(tx, input.from, target);
      await this.deps.audit.recordIn(tx, {
        actorId: actor.id,
        action: "redirect.created",
        objectType: "redirect",
        objectId: saved.id,
        outcome: "success",
        ipAddress: actor.ipAddress ?? null,
        userAgent: actor.userAgent ?? null,
      });
      return {
        value: { id: saved.id, from: saved.fromPath, to: saved.toPath, createdAt: saved.createdAt },
        tags: [],
      };
    });
  }

  async deleteRedirect(actor: Actor, id: string): Promise<void> {
    await this.write(async (tx) => {
      const found = await this.repo.findRedirectById(tx, id);
      if (!found) throw notFoundError();
      await this.repo.deleteRedirectById(tx, id);
      await this.deps.audit.recordIn(tx, {
        actorId: actor.id,
        action: "redirect.deleted",
        objectType: "redirect",
        objectId: id,
        outcome: "success",
        ipAddress: actor.ipAddress ?? null,
        userAgent: actor.userAgent ?? null,
      });
      return { value: undefined, tags: [] };
    });
  }

  /** Whether a published item is served at this path (the address scheme is in `publicPath`). */
  private async isLivePath(tx: Db, path: string): Promise<boolean> {
    const two = /^\/(services|portfolio)\/([^/]+)$/.exec(path);
    const one = /^\/([^/]+)$/.exec(path);
    const [type, slug] = two
      ? [two[1] === "services" ? ("SERVICE" as const) : ("PROJECT" as const), two[2]!]
      : one
        ? (["PAGE", one[1]!] as const)
        : [null, null];
    if (!type || !slug) return false;
    return Boolean(await this.repo.findPublished(tx, type, slug));
  }

  async resolveRedirect(path: string): Promise<{ toPath: string } | null> {
    const found = await this.repo.findRedirect(this.repo.client, path);
    return found ? { toPath: found.toPath } : null;
  }

  // ---------- internals ----------

  /** Runs a change in one transaction, then tells the web app what to refresh (after commit). */
  private async write<T>(work: (tx: Db) => Promise<{ value: T; tags: string[] }>): Promise<T> {
    let result: { value: T; tags: string[] };
    try {
      result = await this.repo.transaction(work);
    } catch (err) {
      throw this.mapDbError(err);
    }
    if (result.tags.length > 0) this.deps.afterCommit?.(result.tags);
    return result.value;
  }

  private mapDbError(err: unknown): unknown {
    const code = (err as { code?: string } | null)?.code;
    if (code === "P2002") {
      return new AppError(
        409,
        "slug_taken",
        "Another item of this kind already uses that address.",
      );
    }
    return err;
  }

  private async mustFind(db: Db, id: string): Promise<ItemWithLive> {
    // Not a UUID, or no such item: the same answer (FR-ACC-04).
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw notFoundError();
    const item = await this.repo.findById(db, id);
    if (!item) throw notFoundError();
    return item;
  }

  private async view(db: Db, id: string): Promise<ContentView> {
    return this.toView(await this.mustFind(db, id));
  }

  private assertRevision(item: ItemWithLive, revision: number) {
    if (item.revision !== revision) throw this.conflict(item.revision);
  }

  private conflict(currentRevision: number) {
    return new AppError(
      409,
      "conflict",
      "Someone saved changes to this item since you opened it. Reload to see them.",
      { details: { currentRevision } },
    );
  }

  private assertNotTrashed(item: ItemWithLive) {
    if (item.state === "TRASH") {
      throw new AppError(409, "in_trash", "Restore this item from Trash before changing it.");
    }
  }

  private wrongState(state: ContentState, wanted: string) {
    return new AppError(
      409,
      "invalid_state",
      `An item that is ${state.toLowerCase()} cannot be ${wanted}.`,
    );
  }

  private assertSlugAllowed(type: ContentType, slug: string) {
    if (isReservedSlug(type, slug)) {
      throw new AppError(
        422,
        "slug_reserved",
        "That address is used by the website. Choose another.",
        {
          fieldErrors: { slug: ["reserved"] },
        },
      );
    }
  }

  private async problemsFor(
    item: ItemWithLive | { type: ContentType; title: string; slug: string; draft: unknown },
  ) {
    const ids = findMediaRefs(item.draft).map((ref) => ref.id);
    const media =
      this.deps.mediaStatus && ids.length ? await this.deps.mediaStatus(ids) : new Map();
    const home = "system" in item && item.system === true;
    const problems = publishProblems(
      { type: item.type, title: item.title, slug: item.slug, content: item.draft, system: home },
      media,
    );
    const merge = (more: Record<string, string[]>) => {
      for (const [field, codes] of Object.entries(more)) (problems[field] ??= []).push(...codes);
    };
    merge(typeProblems(item.type, item.draft, { home, now: this.deps.clock.now() }));
    merge(await this.referenceProblems(item.type, item.draft));
    return problems;
  }

  /** Categories, tags and related items named in the content must still exist (FR-PRM-02, FR-SVM-04). */
  private async referenceProblems(type: ContentType, draft: unknown) {
    const c = asRecord(draft);
    const out: Record<string, string[]> = {};
    const db = this.repo.client;
    const check = async (
      field: string,
      ids: unknown,
      lookup: (ids: string[]) => Promise<Set<string>>,
    ) => {
      if (!Array.isArray(ids) || ids.length === 0) return;
      const wanted = ids.filter((v): v is string => typeof v === "string");
      const found = await lookup(wanted);
      if (wanted.some((id) => !found.has(id))) out[`content.${field}`] = ["not_found"];
    };
    if (type === "PROJECT") {
      await check("categoryIds", c["categoryIds"], (ids) =>
        this.repo.existingTaxonomyIds(db, "category", ids),
      );
      await check("tagIds", c["tagIds"], (ids) => this.repo.existingTaxonomyIds(db, "tag", ids));
      await check("relatedServiceIds", c["relatedServiceIds"], (ids) =>
        this.repo.existingContentIds(db, "SERVICE", ids),
      );
    }
    if (type === "SERVICE") {
      await check("relatedProjectIds", c["relatedProjectIds"], (ids) =>
        this.repo.existingContentIds(db, "PROJECT", ids),
      );
      await check("relatedTestimonialIds", c["relatedTestimonialIds"], (ids) =>
        this.repo.existingContentIds(db, "TESTIMONIAL", ids),
      );
    }
    if (type === "TESTIMONIAL") {
      await check("relatedServiceId", c["relatedServiceId"] ? [c["relatedServiceId"]] : [], (ids) =>
        this.repo.existingContentIds(db, "SERVICE", ids),
      );
      await check("relatedProjectId", c["relatedProjectId"] ? [c["relatedProjectId"]] : [], (ids) =>
        this.repo.existingContentIds(db, "PROJECT", ids),
      );
    }
    return out;
  }

  /** The type's own limits and shapes; returns the cleaned fields (rich text rebuilt, currency upper-cased). */
  private parseFields(type: ContentType, home: boolean, content: unknown): Record<string, unknown> {
    const result = draftFieldsSchemaFor(type, { home }).safeParse(content ?? {});
    if (result.success) return result.data as Record<string, unknown>;
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of result.error.issues) {
      const key = ["content", ...issue.path.map(String)].join(".");
      (fieldErrors[key] ??= []).push(issue.message);
    }
    throw new AppError(400, "invalid_request", "Check the details and try again.", { fieldErrors });
  }

  private assertTitleLength(type: ContentType, title: string) {
    if ([...title].length > TITLE_LIMITS[type]) {
      throw new AppError(400, "invalid_request", "Check the details and try again.", {
        fieldErrors: { title: ["too_long"] },
      });
    }
  }

  private homeLocked() {
    return new AppError(
      409,
      "home_locked",
      "The Home page cannot be unpublished or deleted. Use maintenance mode to take the site offline.",
    );
  }

  private async assertPublishable(item: ItemWithLive) {
    const problems = await this.problemsFor(item);
    if (Object.keys(problems).length > 0) {
      throw new AppError(422, "publish_blocked", "Fill in the missing details before publishing.", {
        fieldErrors: problems,
      });
    }
  }

  private async uniqueSlug(db: Db, type: ContentType, base: string): Promise<string> {
    let candidate = base;
    for (let n = 2; n < 1000; n += 1) {
      const taken = await this.repo.findBySlug(db, type, candidate);
      if (!taken && !isReservedSlug(type, candidate)) return candidate;
      candidate = `${base.slice(0, 70)}-${n}`;
    }
    throw new AppError(409, "slug_taken", "No free address could be proposed. Type one.");
  }

  /** Updates the item guarded by its revision (FR-CNT-13), refusing a stale writer. */
  private async save(
    tx: Db,
    item: ItemWithLive,
    revision: number,
    data: Prisma.ContentItemUncheckedUpdateManyInput,
  ) {
    const ok = await this.repo.updateWithRevision(tx, item.id, revision, data);
    if (!ok) {
      const current = await this.repo.findById(tx, item.id);
      throw this.conflict(current?.revision ?? revision);
    }
  }

  private async snapshot(
    tx: Db,
    itemId: string,
    data: { title: string; slug: string; content: unknown },
    authorId: string | null,
    reason: "publish" | "save" | "restore",
  ) {
    const number = await this.repo.nextVersionNumber(tx, itemId);
    const version = await this.repo.createVersion(tx, {
      itemId,
      number,
      title: data.title,
      slug: data.slug,
      content: data.content as Prisma.InputJsonValue,
      authorId,
      reason,
    });
    const current = await this.repo.findById(tx, itemId);
    await this.repo.pruneVersions(
      tx,
      itemId,
      number,
      CONTENT_VERSIONS_KEPT,
      current?.publishedVersionId ?? null,
    );
    return version;
  }

  /**
   * Makes the working copy the live copy: snapshot, serve it at the item's address, and keep any
   * former address working with a redirect (BR-06). Shared with the scheduler.
   */
  async goLive(
    tx: Db,
    item: ItemWithLive,
    authorId: string | null,
    action: string,
    actor: Actor | null,
  ): Promise<string[]> {
    const now = this.deps.clock.now();
    await this.save(tx, item, item.revision, {
      state: "PUBLISHED",
      scheduledFor: null,
      publishedAt: item.publishedAt ?? now,
      publishedSlug: item.slug,
    });
    const version = await this.snapshot(
      tx,
      item.id,
      { title: item.title, slug: item.slug, content: item.draft },
      authorId,
      "publish",
    );
    await this.repo.setPublishedVersion(tx, item.id, version.id);

    const oldSlug = item.publishedSlug;
    const newPath = publicPath(item.type, item.slug);
    if (newPath) {
      // An address that is live again must not also redirect away.
      await this.repo.deleteRedirectFrom(tx, newPath);
      const oldPath = oldSlug && oldSlug !== item.slug ? publicPath(item.type, oldSlug) : null;
      if (oldPath) await this.redirect(tx, oldPath, newPath);
    }
    await this.deps.audit.recordIn(tx, {
      actorId: actor?.id ?? null,
      action,
      objectType: "content",
      objectId: item.id,
      outcome: "success",
      ipAddress: actor?.ipAddress ?? null,
      userAgent: actor?.userAgent ?? null,
      detail: { type: item.type },
    });
    return contentTags(item.type, oldSlug, item.slug);
  }

  /**
   * Adds from -> to with no chains (FR-SEO-04). Loops cannot form: the new address has just been
   * freed of any redirect of its own, so following `to` always ends there. Redirects the Owner
   * adds by hand (Phase 4) will need an explicit loop check.
   */
  private async redirect(tx: Db, from: string, to: string) {
    if (from === to) return;
    await this.repo.repointRedirects(tx, from, to);
    await this.repo.saveRedirect(tx, from, to);
  }

  private async audit(
    tx: Db,
    actor: Actor,
    action: string,
    objectId: string,
    detail?: Record<string, string | number | boolean | null>,
  ) {
    await this.deps.audit.recordIn(tx, {
      actorId: actor.id,
      action,
      objectType: "content",
      objectId,
      outcome: "success",
      ipAddress: actor.ipAddress ?? null,
      userAgent: actor.userAgent ?? null,
      ...(detail ? { detail } : {}),
    });
  }

  private toView(item: ItemWithLive): ContentView {
    const live = item.publishedVersion;
    const hasDraftChanges =
      !!live &&
      (live.title !== item.title ||
        live.slug !== item.slug ||
        canonical(live.content) !== canonical(item.draft));
    return {
      id: item.id,
      type: item.type,
      title: item.title,
      slug: item.slug,
      state: item.state,
      content: item.draft,
      revision: item.revision,
      scheduledFor: item.scheduledFor,
      publishedAt: item.publishedAt,
      trashedAt: item.trashedAt,
      system: item.system,
      publicPath: publicPath(item.type, item.slug),
      hasDraftChanges,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    };
  }

  private toPublic(item: ItemWithLive): PublicContent | null {
    const live = item.publishedVersion;
    if (!live || !item.publishedSlug) return null;
    return {
      type: item.type,
      title: live.title,
      slug: item.publishedSlug,
      content: publicFields(item.type, live.content),
      publishedAt: item.publishedAt,
      path: publicPath(item.type, item.publishedSlug),
    };
  }
}
