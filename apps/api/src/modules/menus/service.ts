import {
  publicPath,
  type MenuEntryInput,
  type MenuKindName,
  type UpdateMenuEntryInput,
} from "@app/shared";
import { AppError, notFoundError } from "../../lib/errors.js";
import type { AuditService } from "../audit/service.js";
import type { Db, MenuRepository, MenuRow } from "./repository.js";

export interface MenuActor {
  id: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface MenuEntryView {
  id: string;
  menu: MenuKindName;
  label: string;
  position: number;
  visible: boolean;
  /** "content" points at an item; "address" at a page of the site or an outside address. */
  target:
    | { kind: "content"; id: string; type: string; title: string; state: string }
    | { kind: "address"; url: string; external: boolean };
  /** FR-PGM-07: why visitors will not see it, when that is not the Owner's choice. */
  warning: "target_unpublished" | "target_missing" | null;
}

export interface PublicMenuEntry {
  label: string;
  path: string;
  external: boolean;
}

interface Deps {
  repo: MenuRepository;
  audit: AuditService;
  /** Called with cache tags once a change has committed (FR-NAV-03). */
  afterCommit?: (tags: string[]) => void;
}

const MENU_TAGS = ["menus"];
const TARGET_TYPES = new Set(["PAGE", "SERVICE", "PROJECT"]);

// FR-PGM-06, 07; FR-NAV-03, 04: the primary and footer menus.
export class MenuService {
  constructor(private readonly deps: Deps) {}

  private get repo() {
    return this.deps.repo;
  }

  async list(): Promise<MenuEntryView[]> {
    return (await this.repo.list(this.repo.client)).map((row) => this.toView(row));
  }

  async create(actor: MenuActor, input: MenuEntryInput): Promise<MenuEntryView> {
    const row = await this.write(async (tx) => {
      if (input.contentId) await this.assertTarget(tx, input.contentId);
      const created = await this.repo.create(tx, {
        menu: input.menu,
        label: input.label,
        contentId: input.contentId ?? null,
        url: input.url ?? null,
        visible: input.visible,
        position: await this.repo.nextPosition(tx, input.menu),
      });
      await this.audit(tx, actor, "menu.entry_created", created.id, { menu: input.menu });
      return created;
    });
    return this.toView(row);
  }

  async update(actor: MenuActor, id: string, input: UpdateMenuEntryInput): Promise<MenuEntryView> {
    const row = await this.write(async (tx) => {
      const current = await this.mustFind(tx, id);
      // An entry has exactly one target: changing to one kind clears the other.
      const contentId =
        input.contentId !== undefined ? input.contentId : input.url ? null : current.contentId;
      const url = input.url !== undefined ? input.url : input.contentId ? null : current.url;
      if ((contentId === null) === (url === null)) {
        throw new AppError(400, "invalid_request", "Choose one target.", {
          fieldErrors: { url: ["one_target"] },
        });
      }
      if (contentId) await this.assertTarget(tx, contentId);
      const updated = await this.repo.update(tx, id, {
        ...(input.label !== undefined ? { label: input.label } : {}),
        ...(input.visible !== undefined ? { visible: input.visible } : {}),
        contentId,
        url,
      });
      await this.audit(tx, actor, "menu.entry_updated", id, { menu: current.menu });
      return updated;
    });
    return this.toView(row);
  }

  async remove(actor: MenuActor, id: string): Promise<void> {
    await this.write(async (tx) => {
      const current = await this.mustFind(tx, id);
      await this.repo.remove(tx, id);
      await this.audit(tx, actor, "menu.entry_deleted", id, { menu: current.menu });
    });
  }

  /** The new order of one menu; it must name exactly the entries that exist (FR-CNT-13 spirit). */
  async reorder(actor: MenuActor, menu: MenuKindName, ids: string[]): Promise<void> {
    await this.write(async (tx) => {
      const current = (await this.repo.list(tx, menu)).map((row) => row.id);
      if (current.length !== ids.length || !current.every((id) => ids.includes(id))) {
        throw new AppError(
          409,
          "stale_list",
          "The menu changed since you opened it. Reload it and try again.",
        );
      }
      await this.repo.setPositions(tx, ids);
      await this.audit(tx, actor, "menu.reordered", ids[0] ?? menu, { menu });
    });
  }

  /** What visitors see (FR-NAV-03, 04): visible entries in order, and only those whose target is published. */
  async getPublic(): Promise<Record<"primary" | "footer", PublicMenuEntry[]>> {
    const out: Record<"primary" | "footer", PublicMenuEntry[]> = { primary: [], footer: [] };
    for (const row of await this.repo.list(this.repo.client)) {
      const view = this.toView(row);
      if (!row.visible || view.warning) continue;
      const entry = this.publicEntry(row);
      if (entry) out[row.menu === "PRIMARY" ? "primary" : "footer"].push(entry);
    }
    return out;
  }

  // ---------- internals ----------

  private publicEntry(row: MenuRow): PublicMenuEntry | null {
    if (row.content) {
      const path = row.content.publishedSlug
        ? publicPath(row.content.type, row.content.publishedSlug)
        : null;
      return path ? { label: row.label, path, external: false } : null;
    }
    if (!row.url) return null;
    return { label: row.label, path: row.url, external: row.url.startsWith("https://") };
  }

  private toView(row: MenuRow): MenuEntryView {
    const content = row.content;
    return {
      id: row.id,
      menu: row.menu,
      label: row.label,
      position: row.position,
      visible: row.visible,
      target: content
        ? {
            kind: "content",
            id: content.id,
            type: content.type,
            title: content.title,
            state: content.state,
          }
        : { kind: "address", url: row.url ?? "", external: (row.url ?? "").startsWith("https://") },
      warning: content
        ? content.state === "PUBLISHED"
          ? null
          : "target_unpublished"
        : row.contentId
          ? "target_missing"
          : null,
    };
  }

  private async assertTarget(tx: Db, contentId: string) {
    const target = await this.repo.findTarget(tx, contentId);
    if (!target || target.state === "TRASH" || !TARGET_TYPES.has(target.type)) {
      throw new AppError(400, "invalid_request", "Choose a page, service or project.", {
        fieldErrors: { contentId: ["not_found"] },
      });
    }
  }

  private async mustFind(db: Db, id: string) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw notFoundError();
    const row = await this.repo.find(db, id);
    if (!row) throw notFoundError();
    return row;
  }

  private async write<T>(work: (tx: Db) => Promise<T>): Promise<T> {
    let result: T;
    try {
      result = await this.repo.transaction(work);
    } catch (err) {
      if ((err as { code?: string } | null)?.code === "P2002") {
        throw new AppError(409, "conflict", "The menu changed at the same moment. Try again.");
      }
      throw err;
    }
    this.deps.afterCommit?.(MENU_TAGS);
    return result;
  }

  private async audit(
    tx: Db,
    actor: MenuActor,
    action: string,
    id: string,
    detail: Record<string, string>,
  ) {
    await this.deps.audit.recordIn(tx, {
      actorId: actor.id,
      action,
      objectType: "menu",
      objectId: id,
      outcome: "success",
      ipAddress: actor.ipAddress ?? null,
      userAgent: actor.userAgent ?? null,
      detail,
    });
  }
}
