import { randomUUID } from "node:crypto";
import {
  ACCEPTED_MEDIA_LABEL,
  type ListMediaQuery,
  type MediaKind,
  type UpdateMediaInput,
  type UploadDetailsInput,
} from "@app/shared";
import { MEDIA_POLICY } from "../../config/media.js";
import type { Prisma } from "../../generated/prisma/client.js";
import type { BlobStore } from "../../integrations/blob/blob-store.js";
import { BackgroundJobs, Semaphore } from "../../lib/background.js";
import { AppError, notFoundError } from "../../lib/errors.js";
import type { AuditService } from "../audit/service.js";
import { detectType, type Detected } from "./inspect.js";
import { processImage, type ProcessedFile } from "./images.js";
import { checkPdf } from "./pdf.js";
import type { MediaRepository } from "./repository.js";
import { sanitizeSvg } from "./svg.js";

export interface MediaActor {
  id: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface UploadedFile {
  buffer: Buffer;
  /** The name it arrived with. Display only: never used as a storage path. */
  filename: string;
}

/** FR-MED-09: somewhere a library item is used. */
export interface MediaUsage {
  type: "content" | "setting";
  id: string;
  label: string;
  /** Content only: its kind and state, so the Owner knows what is affected. */
  contentType?: string;
  state?: string;
}

export type MediaReadiness = (
  ids: string[],
) => Promise<Map<string, { kind: MediaKind; ready: boolean }>>;

export interface MediaUsageSource {
  find(mediaId: string): Promise<MediaUsage[]>;
}

interface StoredEntry {
  key: string;
  url: string;
  role: "original" | "variant";
  mimeType: string;
  width: number;
  bytes: number;
}

export interface MediaView {
  id: string;
  kind: MediaKind;
  mimeType: string;
  originalName: string;
  title: string | null;
  altText: string | null;
  decorative: boolean;
  caption: string | null;
  width: number | null;
  height: number | null;
  bytes: number;
  /** The cleaned copy in the original format. */
  url: string;
  /** A small picture for lists (null for documents). */
  thumbUrl: string | null;
  files: { url: string; mimeType: string; width: number; role: "original" | "variant" }[];
  /** True when it may be used publicly: it has alternative text or is marked decorative (FR-MED-07). */
  readyForPublic: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface PublicMedia {
  id: string;
  kind: MediaKind;
  mimeType: string;
  url: string;
  width: number | null;
  height: number | null;
  /** The alternative text; empty for a decorative image. */
  alt: string | null;
  decorative: boolean;
  caption: string | null;
  files: { url: string; mimeType: string; width: number }[];
}

interface Deps {
  repo: MediaRepository;
  audit: AuditService;
  blob: BlobStore;
  usage: MediaUsageSource[];
  jobs?: BackgroundJobs;
  /** Called with cache tags once a change has committed, so pages that show the picture refresh. */
  afterCommit?: (tags: string[]) => void;
}

type AssetRow = NonNullable<Awaited<ReturnType<MediaRepository["find"]>>>;

const storageDown = () =>
  new AppError(
    503,
    "storage_unavailable",
    "The file could not be saved because file storage is not available. Try again in a minute.",
  );

function cleanName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const cleaned = [...base]
    .filter((ch) => ch.charCodeAt(0) > 0x1f && ch.charCodeAt(0) !== 0x7f)
    .join("")
    .trim()
    .slice(0, 120);
  return cleaned || "file";
}

export class MediaService {
  readonly jobs: BackgroundJobs;
  private readonly lanes = new Semaphore(MEDIA_POLICY.concurrency);

  constructor(private readonly deps: Deps) {
    this.jobs = deps.jobs ?? new BackgroundJobs();
  }

  private get repo() {
    return this.deps.repo;
  }

  // ---------- reading ----------

  async list(query: ListMediaQuery): Promise<MediaView[]> {
    const rows = await this.repo.list(this.repo.client, query);
    return rows.map((row) => this.toView(row));
  }

  async get(id: string): Promise<{ item: MediaView; usages: MediaUsage[] }> {
    const row = await this.mustFind(id);
    return { item: this.toView(row), usages: await this.usages(id) };
  }

  /** FR-MED-10: how much is stored and how much is left. */
  async storage() {
    const { bytes, items } = await this.repo.storageTotals(this.repo.client);
    const limit = MEDIA_POLICY.storageLimitBytes;
    return {
      usedBytes: bytes,
      limitBytes: limit,
      remainingBytes: Math.max(0, limit - bytes),
      items,
    };
  }

  /** Several items at once for one page; an unknown id is simply left out. */
  async getPublicMany(ids: string[]): Promise<PublicMedia[]> {
    const unique = [...new Set(ids.map((id) => id.toLowerCase()))];
    const rows = await this.repo.findMany(this.repo.client, unique);
    return rows.flatMap((row) => {
      const files = row.files as unknown as StoredEntry[];
      const original = files.find((f) => f.role === "original");
      if (!original) return [];
      return [
        {
          id: row.id,
          kind: row.kind,
          mimeType: row.mimeType,
          url: original.url,
          width: row.width,
          height: row.height,
          alt: row.decorative ? "" : row.altText,
          decorative: row.decorative,
          caption: row.caption,
          files: files.map((f) => ({ url: f.url, mimeType: f.mimeType, width: f.width })),
        },
      ];
    });
  }

  /** What a visitor's browser needs to show an item, nothing more. */
  async getPublic(id: string): Promise<PublicMedia> {
    const row = await this.mustFind(id);
    const files = row.files as unknown as StoredEntry[];
    const original = files.find((f) => f.role === "original");
    if (!original) throw notFoundError();
    return {
      id: row.id,
      kind: row.kind,
      mimeType: row.mimeType,
      url: original.url,
      width: row.width,
      height: row.height,
      alt: row.decorative ? "" : row.altText,
      decorative: row.decorative,
      caption: row.caption,
      files: files.map((f) => ({ url: f.url, mimeType: f.mimeType, width: f.width })),
    };
  }

  /**
   * What other modules need to know before they accept a reference (FR-MED-07): whether each item
   * exists, what kind it is, and whether it may be shown publicly (alternative text or decorative).
   */
  async readiness(ids: string[]): Promise<Map<string, { kind: MediaKind; ready: boolean }>> {
    const unique = [...new Set(ids.map((id) => id.toLowerCase()))];
    const rows = unique.length ? await this.repo.findMany(this.repo.client, unique) : [];
    return new Map(
      rows.map((row) => [
        row.id,
        {
          kind: row.kind,
          ready: row.kind === "DOCUMENT" || row.decorative || !!row.altText?.trim(),
        },
      ]),
    );
  }

  /** The public details of an item, or null if it is gone. */
  async findPublic(id: string): Promise<PublicMedia | null> {
    try {
      return await this.getPublic(id);
    } catch {
      return null;
    }
  }

  async usages(id: string): Promise<MediaUsage[]> {
    const found = await Promise.all(this.deps.usage.map((source) => source.find(id)));
    return found.flat();
  }

  // ---------- writing ----------

  async upload(
    actor: MediaActor,
    file: UploadedFile,
    details: UploadDetailsInput,
  ): Promise<MediaView> {
    const detected = await detectType(file.buffer);
    this.assertSize(detected, file.buffer.length);
    return this.lanes.run(async () => {
      const processed = await this.process(detected, file.buffer);
      const id = randomUUID();
      const stored = await this.storeAll(id, 1, processed.files);
      try {
        const row = await this.repo.transaction(async (tx) => {
          const created = await this.repo.insert(tx, {
            id,
            kind: detected.kind,
            mimeType: detected.mime,
            originalName: cleanName(file.filename),
            title: details.title ?? null,
            altText: details.altText ?? null,
            decorative: details.decorative ?? false,
            caption: details.caption ?? null,
            width: processed.width,
            height: processed.height,
            bytes: stored.bytes,
            files: stored.entries as unknown as Prisma.InputJsonValue,
            generation: 1,
            uploadedById: actor.id,
          });
          await this.audit(tx, actor, "media.uploaded", id, {
            kind: detected.kind,
            type: detected.mime,
          });
          return created;
        });
        return this.toView(row);
      } catch (err) {
        this.discard(stored.entries.map((e) => e.key));
        throw err;
      }
    });
  }

  /** Swaps the file but keeps the item, so everything that uses it stays correct (FR-MED-09). */
  async replace(actor: MediaActor, id: string, file: UploadedFile): Promise<MediaView> {
    const before = await this.mustFind(id);
    const detected = await detectType(file.buffer);
    if (detected.kind !== before.kind) {
      throw new AppError(
        422,
        "kind_mismatch",
        "Replace it with a file of the same kind: a picture for a picture, a document for a document.",
      );
    }
    this.assertSize(detected, file.buffer.length);
    return this.lanes.run(async () => {
      const processed = await this.process(detected, file.buffer);
      const generation = before.generation + 1;
      const stored = await this.storeAll(id, generation, processed.files);
      const oldKeys = (before.files as unknown as StoredEntry[]).map((e) => e.key);
      try {
        const row = await this.repo.transaction(async (tx) => {
          const updated = await this.repo.update(tx, id, {
            mimeType: detected.mime,
            originalName: cleanName(file.filename),
            width: processed.width,
            height: processed.height,
            bytes: stored.bytes,
            files: stored.entries as unknown as Prisma.InputJsonValue,
            generation,
          });
          await this.audit(tx, actor, "media.replaced", id, {
            kind: detected.kind,
            type: detected.mime,
          });
          return updated;
        });
        this.discard(oldKeys);
        this.deps.afterCommit?.(["media"]);
        return this.toView(row);
      } catch (err) {
        this.discard(stored.entries.map((e) => e.key));
        throw err;
      }
    });
  }

  async update(actor: MediaActor, id: string, patch: UpdateMediaInput): Promise<MediaView> {
    await this.mustFind(id);
    const row = await this.repo.transaction(async (tx) => {
      const updated = await this.repo.update(tx, id, {
        ...(patch.title !== undefined ? { title: patch.title } : {}),
        ...(patch.altText !== undefined ? { altText: patch.altText } : {}),
        ...(patch.caption !== undefined ? { caption: patch.caption } : {}),
        ...(patch.decorative !== undefined ? { decorative: patch.decorative } : {}),
      });
      await this.audit(tx, actor, "media.updated", id, {
        fields: Object.keys(patch)
          .filter((k) => patch[k as keyof UpdateMediaInput] !== undefined)
          .join(","),
      });
      return updated;
    });
    this.deps.afterCommit?.(["media"]);
    return this.toView(row);
  }

  /** FR-MED-09: refused while anything uses it; the answer says where. */
  async remove(actor: MediaActor, id: string): Promise<void> {
    const row = await this.mustFind(id);
    const usages = await this.usages(id);
    if (usages.length > 0) {
      throw new AppError(
        409,
        "in_use",
        "This item is still used. Replace the file instead, or take it out of the places listed.",
        { details: { usages } },
      );
    }
    await this.repo.transaction(async (tx) => {
      await this.repo.remove(tx, id);
      await this.audit(tx, actor, "media.deleted", id, { kind: row.kind });
    });
    this.discard((row.files as unknown as StoredEntry[]).map((e) => e.key));
    this.deps.afterCommit?.(["media"]);
  }

  // ---------- internals ----------

  private async mustFind(id: string): Promise<AssetRow> {
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw notFoundError();
    const row = await this.repo.find(this.repo.client, id);
    if (!row) throw notFoundError();
    return row;
  }

  private assertSize(detected: Detected, bytes: number) {
    const max =
      detected.kind === "DOCUMENT" ? MEDIA_POLICY.documentMaxBytes : MEDIA_POLICY.imageMaxBytes;
    if (bytes > max) {
      throw new AppError(
        413,
        "file_too_large",
        `That file is too large. ${detected.kind === "DOCUMENT" ? "Documents" : "Pictures"} can be up to ${Math.round(max / 1024 / 1024)} MB.`,
      );
    }
  }

  /** Decides what is kept: for pictures the rebuilt copies, for SVG the sanitised text, for PDF the file. */
  private async process(
    detected: Detected,
    buffer: Buffer,
  ): Promise<{ width: number | null; height: number | null; files: ProcessedFile[] }> {
    if (detected.kind === "IMAGE") return processImage(buffer, detected.mime);
    if (detected.kind === "VECTOR") {
      const clean = sanitizeSvg(buffer.toString("utf8"));
      return {
        width: clean.width,
        height: clean.height,
        files: [
          {
            role: "original",
            mimeType: "image/svg+xml",
            extension: "svg",
            width: clean.width ?? 0,
            buffer: Buffer.from(clean.svg, "utf8"),
          },
        ],
      };
    }
    checkPdf(buffer);
    return {
      width: null,
      height: null,
      files: [
        { role: "original", mimeType: "application/pdf", extension: "pdf", width: 0, buffer },
      ],
    };
  }

  /** Stores every file, or none: if one fails, the ones already stored are removed. */
  private async storeAll(id: string, generation: number, files: ProcessedFile[]) {
    const done: StoredEntry[] = [];
    try {
      await Promise.all(
        files.map(async (file) => {
          const name =
            file.role === "original"
              ? `original.${file.extension}`
              : `w${file.width}.${file.extension}`;
          const stored = await this.deps.blob.put(
            `media/${id}/g${generation}/${name}`,
            file.buffer,
            {
              contentType: file.mimeType,
            },
          );
          done.push({
            key: stored.key,
            url: stored.url,
            role: file.role,
            mimeType: file.mimeType,
            width: file.width,
            bytes: file.buffer.length,
          });
        }),
      );
    } catch (err) {
      this.discard(done.map((e) => e.key));
      console.error("Storing media failed:", err instanceof Error ? err.message : err);
      throw storageDown();
    }
    done.sort((a, b) => (a.role === b.role ? a.width - b.width : a.role === "original" ? -1 : 1));
    return { entries: done, bytes: done.reduce((sum, e) => sum + e.bytes, 0) };
  }

  /** Removes stored files in the background; a failure is logged and never blocks the Owner. */
  private discard(keys: string[]) {
    if (keys.length === 0) return;
    this.jobs.run("Removing stored media files", () => this.deps.blob.delete(keys));
  }

  private async audit(
    tx: Parameters<AuditService["recordIn"]>[0],
    actor: MediaActor,
    action: string,
    id: string,
    detail: Record<string, string>,
  ) {
    await this.deps.audit.recordIn(tx, {
      actorId: actor.id,
      action,
      objectType: "media",
      objectId: id,
      outcome: "success",
      ipAddress: actor.ipAddress ?? null,
      userAgent: actor.userAgent ?? null,
      detail,
    });
  }

  private toView(row: AssetRow): MediaView {
    const files = row.files as unknown as StoredEntry[];
    const original = files.find((f) => f.role === "original");
    const small = files.filter((f) => f.role === "variant").sort((a, b) => a.width - b.width)[0];
    return {
      id: row.id,
      kind: row.kind,
      mimeType: row.mimeType,
      originalName: row.originalName,
      title: row.title,
      altText: row.altText,
      decorative: row.decorative,
      caption: row.caption,
      width: row.width,
      height: row.height,
      bytes: row.bytes,
      url: original?.url ?? "",
      thumbUrl: row.kind === "DOCUMENT" ? null : ((small ?? original)?.url ?? null),
      files: files.map((f) => ({ url: f.url, mimeType: f.mimeType, width: f.width, role: f.role })),
      readyForPublic: row.kind === "DOCUMENT" || row.decorative || !!row.altText?.trim(),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}

export { ACCEPTED_MEDIA_LABEL };
