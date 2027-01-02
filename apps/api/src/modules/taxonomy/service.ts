import { proposeSlug, type TaxonomyKind } from "@app/shared";
import { AppError, notFoundError } from "../../lib/errors.js";
import type { AuditService } from "../audit/service.js";
import type { Db, TaxonomyRepository, TaxonomyRow } from "./repository.js";

export interface TaxonomyActor {
  id: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}

/** What taxonomy needs from content, injected so the modules stay apart. */
export interface ContentPort {
  projectsUsing(
    field: "categoryIds" | "tagIds",
    id: string,
  ): Promise<{ id: string; title: string; state: string }[]>;
  rewriteTaxonomy(
    tx: Db,
    field: "categoryIds" | "tagIds",
    from: string,
    to: string | null,
  ): Promise<string[]>;
  refresh(tags: string[]): void;
  /** Live projects using a category or tag (the public lists show only those in use). */
  publishedProjectCount(field: "categoryIds" | "tagIds", id: string): Promise<number>;
}

interface Deps {
  repo: TaxonomyRepository;
  audit: AuditService;
  content: ContentPort;
}

export interface TaxonomyView extends TaxonomyRow {
  /** How many projects use it (FR-PRM-08: shown before deleting). */
  projects: number;
}

const fieldOf = (kind: TaxonomyKind) =>
  (kind === "categories" ? "categoryIds" : "tagIds") as "categoryIds" | "tagIds";
const objectType = (kind: TaxonomyKind) => (kind === "categories" ? "category" : "tag");
const validId = (id: string) => /^[0-9a-f-]{36}$/i.test(id);

// FR-PRM-02, 03, 08: categories and tags for projects.
export class TaxonomyService {
  constructor(private readonly deps: Deps) {}

  private get repo() {
    return this.deps.repo;
  }

  async list(kind: TaxonomyKind): Promise<TaxonomyView[]> {
    const rows = await this.repo.list(this.repo.client, kind);
    return Promise.all(
      rows.map(async (row) => ({
        ...row,
        projects: (await this.deps.content.projectsUsing(fieldOf(kind), row.id)).length,
      })),
    );
  }

  /** What visitors may filter by: only categories and tags a live project uses. */
  async listPublic(): Promise<Record<TaxonomyKind, (TaxonomyRow & { projects: number })[]>> {
    const result = {} as Record<TaxonomyKind, (TaxonomyRow & { projects: number })[]>;
    for (const kind of ["categories", "tags"] as const) {
      const rows = await this.repo.list(this.repo.client, kind);
      const counted = await Promise.all(
        rows.map(async (row) => ({
          id: row.id,
          name: row.name,
          slug: row.slug,
          projects: await this.deps.content.publishedProjectCount(fieldOf(kind), row.id),
        })),
      );
      result[kind] = counted.filter((row) => row.projects > 0);
    }
    return result;
  }

  /** Which projects use it, so the Owner can decide before deleting (FR-PRM-08). */
  async usage(kind: TaxonomyKind, id: string) {
    await this.mustFind(this.repo.client, kind, id);
    return this.deps.content.projectsUsing(fieldOf(kind), id);
  }

  async create(actor: TaxonomyActor, kind: TaxonomyKind, name: string): Promise<TaxonomyView> {
    const row = await this.repo.transaction(async (tx) => {
      if (await this.repo.nameTaken(tx, kind, name)) throw this.nameTaken();
      let slug = proposeSlug(name);
      for (let n = 2; await this.repo.findBySlug(tx, kind, slug); n += 1)
        slug = `${proposeSlug(name)}-${n}`;
      const created = await this.repo.create(tx, kind, { name, slug });
      await this.audit(tx, actor, kind, "taxonomy.created", created.id);
      return created;
    });
    return { ...row, projects: 0 };
  }

  async rename(
    actor: TaxonomyActor,
    kind: TaxonomyKind,
    id: string,
    name: string,
  ): Promise<TaxonomyView> {
    const row = await this.repo.transaction(async (tx) => {
      await this.mustFind(tx, kind, id);
      if (await this.repo.nameTaken(tx, kind, name, id)) throw this.nameTaken();
      const renamed = await this.repo.rename(tx, kind, id, name);
      await this.audit(tx, actor, kind, "taxonomy.renamed", id);
      return renamed;
    });
    this.deps.content.refresh(["taxonomy"]);
    return { ...row, projects: (await this.deps.content.projectsUsing(fieldOf(kind), id)).length };
  }

  /** FR-PRM-03: everything that used `id` now uses `intoId`; `id` is removed. */
  async merge(
    actor: TaxonomyActor,
    kind: TaxonomyKind,
    id: string,
    intoId: string,
  ): Promise<TaxonomyView> {
    if (id === intoId)
      throw new AppError(400, "invalid_request", "Choose a different one to merge into.");
    const tags = await this.repo.transaction(async (tx) => {
      await this.mustFind(tx, kind, id);
      await this.mustFind(tx, kind, intoId);
      const refresh = await this.deps.content.rewriteTaxonomy(tx, fieldOf(kind), id, intoId);
      await this.repo.remove(tx, kind, id);
      await this.audit(tx, actor, kind, "taxonomy.merged", id, { into: intoId });
      return refresh;
    });
    this.deps.content.refresh([...tags, "taxonomy"]);
    const into = (await this.repo.find(this.repo.client, kind, intoId))!;
    return {
      ...into,
      projects: (await this.deps.content.projectsUsing(fieldOf(kind), intoId)).length,
    };
  }

  /**
   * FR-PRM-08: deleting something projects use needs a replacement, or a clear yes to take it out
   * of those projects. Otherwise nothing changes and the answer lists the projects.
   */
  async remove(
    actor: TaxonomyActor,
    kind: TaxonomyKind,
    id: string,
    choice: { replacementId?: string | undefined; confirmRemoval?: boolean | undefined },
  ): Promise<void> {
    const used = await this.usage(kind, id);
    if (used.length > 0 && !choice.replacementId && choice.confirmRemoval !== true) {
      throw new AppError(
        409,
        "in_use",
        "Projects use this. Choose a replacement, or confirm that it should be removed from them.",
        { details: { projects: used } },
      );
    }
    if (choice.replacementId === id)
      throw new AppError(400, "invalid_request", "Choose a different replacement.");
    const tags = await this.repo.transaction(async (tx) => {
      await this.mustFind(tx, kind, id);
      if (choice.replacementId) await this.mustFind(tx, kind, choice.replacementId);
      const refresh = await this.deps.content.rewriteTaxonomy(
        tx,
        fieldOf(kind),
        id,
        choice.replacementId ?? null,
      );
      await this.repo.remove(tx, kind, id);
      await this.audit(tx, actor, kind, "taxonomy.deleted", id, { projects: used.length });
      return refresh;
    });
    this.deps.content.refresh([...tags, "taxonomy"]);
  }

  private nameTaken() {
    return new AppError(409, "name_taken", "That name is already used.");
  }

  private async mustFind(db: Db, kind: TaxonomyKind, id: string) {
    if (!validId(id)) throw notFoundError();
    const row = await this.repo.find(db, kind, id);
    if (!row) throw notFoundError();
    return row;
  }

  private async audit(
    tx: Db,
    actor: TaxonomyActor,
    kind: TaxonomyKind,
    action: string,
    id: string,
    detail?: Record<string, string | number>,
  ) {
    await this.deps.audit.recordIn(tx, {
      actorId: actor.id,
      action,
      objectType: objectType(kind),
      objectId: id,
      outcome: "success",
      ipAddress: actor.ipAddress ?? null,
      userAgent: actor.userAgent ?? null,
      ...(detail ? { detail } : {}),
    });
  }
}
