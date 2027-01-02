import {
  contrastWarnings,
  PUBLIC_SETTING_KEYS,
  SETTING_DEFAULTS,
  SETTING_KEYS,
  SETTING_SCHEMAS,
  type ContrastWarning,
  type SettingKey,
  type SettingValues,
  type SiteSetting,
} from "@app/shared";
import type { Prisma } from "../../generated/prisma/client.js";
import { AppError } from "../../lib/errors.js";
import type { AuditService } from "../audit/service.js";
import type { Db, SettingsRepository } from "./repository.js";

export interface SettingsActor {
  id: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}

interface Deps {
  repo: SettingsRepository;
  audit: AuditService;
  /** Called with the cache tags to refresh once a change has committed (NFR-PER-07). */
  afterCommit?: (tags: string[]) => void;
  /** Library lookups (FR-SET-01), injected so this module stays apart from media. */
  media?: {
    readiness: (ids: string[]) => Promise<Map<string, { kind: string; ready: boolean }>>;
    findPublic: (id: string) => Promise<unknown>;
  };
}

export class SettingsService {
  constructor(private readonly deps: Deps) {}

  private async stored(db: Db): Promise<Partial<Record<SettingKey, unknown>>> {
    const rows = await this.deps.repo.all(db);
    return Object.fromEntries(rows.map((row) => [row.key, row.value]));
  }

  /**
   * A stored value is re-checked on the way out. If it no longer fits its schema (a rule changed
   * since it was saved) the default is shown instead of failing the whole page.
   */
  private resolve<K extends SettingKey>(key: K, raw: unknown): SettingValues[K] {
    if (raw === undefined) return SETTING_DEFAULTS[key];
    const parsed = SETTING_SCHEMAS[key].safeParse(raw);
    return (parsed.success ? parsed.data : SETTING_DEFAULTS[key]) as SettingValues[K];
  }

  /** Every setting, with the default for any the Owner has not changed. */
  async getAll(): Promise<SettingValues> {
    const stored = await this.stored(this.deps.repo.client);
    return {
      site: this.resolve("site", stored.site),
      theme: this.resolve("theme", stored.theme),
      contact: this.resolve("contact", stored.contact),
      locale: this.resolve("locale", stored.locale),
      profile: this.resolve("profile", stored.profile),
      navigation: this.resolve("navigation", stored.navigation),
    };
  }

  async get<K extends SettingKey>(key: K): Promise<SettingValues[K]> {
    const row = await this.deps.repo.find(this.deps.repo.client, key);
    return this.resolve(key, row?.value);
  }

  /** Saves one setting (already validated against its schema). Returns it with any warnings. */
  async update<K extends SettingKey>(
    actor: SettingsActor,
    key: K,
    value: SettingValues[K],
  ): Promise<{ value: SettingValues[K]; warnings: ContrastWarning[] }> {
    if (key === "site") value = (await this.checkedSite(value as SiteSetting)) as SettingValues[K];
    await this.deps.repo.transaction(async (tx) => {
      await this.deps.repo.save(tx, key, value as Prisma.InputJsonValue, actor.id);
      // Only the name of the setting is recorded, never what it was changed to.
      await this.deps.audit.recordIn(tx, {
        actorId: actor.id,
        action: "settings.updated",
        objectType: "setting",
        objectId: key,
        outcome: "success",
        ipAddress: actor.ipAddress ?? null,
        userAgent: actor.userAgent ?? null,
        detail: { key },
      });
    });
    this.deps.afterCommit?.(["settings"]);
    const warnings = key === "theme" ? contrastWarnings(value as SettingValues["theme"]) : [];
    return { value, warnings };
  }

  /**
   * FR-SET-01: the brand mark and site icon must be pictures in the library that are ready to show
   * (alternative text or decorative). A field left out keeps what is saved.
   */
  private async checkedSite(input: SiteSetting): Promise<SiteSetting> {
    const current = await this.get("site");
    const next: SiteSetting = { ...input };
    const fieldErrors: Record<string, string[]> = {};
    for (const field of ["brandMark", "siteIcon"] as const) {
      if (input[field] === undefined) {
        if (current[field]) next[field] = current[field];
        continue;
      }
      if (input[field] === null) continue;
      const id = input[field].mediaId.toLowerCase();
      const found = (await this.deps.media?.readiness([id]))?.get(id);
      if (!found) fieldErrors[field] = ["media_missing"];
      else if (found.kind === "DOCUMENT") fieldErrors[field] = ["media_not_image"];
      else if (!found.ready) fieldErrors[field] = ["media_alt_missing"];
      else next[field] = { mediaId: id };
    }
    if (Object.keys(fieldErrors).length > 0) {
      throw new AppError(422, "invalid_setting", "Choose a picture that has alternative text.", {
        fieldErrors,
      });
    }
    return next;
  }

  /** FR-MED-09: which settings use a library item. */
  async mediaUsage(mediaId: string) {
    const rows = await this.deps.repo.findReferencing(this.deps.repo.client, mediaId);
    return rows.map((row) => ({ type: "setting" as const, id: row.key, label: row.key }));
  }

  /** What a visitor may know (FR-SET-02: contact details and links are shown publicly). */
  async getPublic(): Promise<Partial<SettingValues> & { brand?: Record<string, unknown> }> {
    const all = await this.getAll();
    const result: Partial<SettingValues> & { brand?: Record<string, unknown> } = {};
    for (const key of SETTING_KEYS) {
      if (PUBLIC_SETTING_KEYS.includes(key)) Object.assign(result, { [key]: all[key] });
    }
    // The brand mark and icon as a page needs them, so the web app makes no second request.
    const find = async (ref?: { mediaId: string } | null) =>
      ref ? ((await this.deps.media?.findPublic(ref.mediaId)) ?? null) : null;
    result.brand = {
      brandMark: await find(all.site.brandMark),
      siteIcon: await find(all.site.siteIcon),
    };
    return result;
  }
}
