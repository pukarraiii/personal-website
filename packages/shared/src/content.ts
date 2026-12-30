import { z } from "zod";
import { CONTENT_STATES, CONTENT_TYPES, type ContentType } from "./enums.js";

// The content lifecycle (FR-CNT-*, BR-01, BR-06, DR-01). One definition for web and API.

// ---------- Public addresses ----------

/**
 * Where each content type is shown to visitors. The SRS lists the pages (Services with a service
 * detail, Portfolio with a project detail, custom pages) but not the addresses: this scheme is a
 * proposal for the Owner to confirm. Changing it later needs redirects (BR-06).
 * Types with no page of their own (testimonials, profile entries, Home sections) have no path.
 */
const PUBLIC_BASE: Record<ContentType, string | null> = {
  SERVICE: "/services",
  PROJECT: "/portfolio",
  PAGE: "",
  TESTIMONIAL: null,
  PROFILE_ENTRY: null,
  HOME_SECTION: null,
};

export function publicPath(type: ContentType, slug: string): string | null {
  const base = PUBLIC_BASE[type];
  return base === null ? null : `${base}/${slug}`;
}

/** URL form of a content type, e.g. PROFILE_ENTRY becomes "profile-entry". */
export function contentTypeToParam(type: ContentType): string {
  return type.toLowerCase().replace(/_/g, "-");
}
export function contentTypeFromParam(value: string): ContentType | null {
  const found = CONTENT_TYPES.find((type) => contentTypeToParam(type) === value);
  return found ?? null;
}

// ---------- Slugs (FR-PGM-08, DR-01, DR-04) ----------

export const SLUG_MAX_LENGTH = 80;
const SLUG_PATTERN = /^[\p{L}\p{N}\p{M}]+(?:-[\p{L}\p{N}\p{M}]+)*$/u;

/** Slugs of custom pages sit at the site root, so they must not collide with a real route. */
export const RESERVED_PAGE_SLUGS: readonly string[] = [
  "admin",
  "api",
  "sign-in",
  "forgot-password",
  "reset-password",
  "setup-authenticator",
  "services",
  "portfolio",
  "testimonials",
  "about",
  "contact",
  "privacy",
  "privacy-notice",
  "cookies",
  "terms",
  "sitemap",
  "robots",
  "search",
];

/** A slug proposed from a title: lower case, letters and digits of any script, joined by hyphens. */
export function proposeSlug(title: string): string {
  const slug = title
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, SLUG_MAX_LENGTH)
    .replace(/-+$/g, "");
  return slug || "item";
}

export const slugSchema = z
  .string()
  .trim()
  .min(1, "required")
  .max(SLUG_MAX_LENGTH, "too_long")
  .regex(SLUG_PATTERN, "invalid");

export function isReservedSlug(type: ContentType, slug: string): boolean {
  return type === "PAGE" && RESERVED_PAGE_SLUGS.includes(slug);
}

// ---------- Input schemas (the API re-validates every request) ----------

export const contentTypeSchema = z.enum(CONTENT_TYPES);
export const contentStateSchema = z.enum(CONTENT_STATES);

const titleSchema = z.string().trim().min(1, "required").max(200, "too_long");
/** The type's own fields. Each type's shape is added with its editor; unknown keys are kept as data. */
const contentFieldsSchema = z.record(z.string().min(1).max(64), z.unknown());

export const createContentSchema = z
  .object({
    type: contentTypeSchema,
    title: titleSchema,
    slug: slugSchema.optional(),
    content: contentFieldsSchema.default({}),
  })
  .strict();
export type CreateContentInput = z.infer<typeof createContentSchema>;

export const updateContentSchema = z
  .object({
    /** The revision the editor last read; a different one means someone else saved (FR-CNT-13). */
    revision: z.number().int().min(1),
    title: titleSchema.optional(),
    slug: slugSchema.optional(),
    content: contentFieldsSchema.optional(),
    /** Autosave only updates the draft; an explicit save also keeps a version (FR-CNT-06/08). */
    source: z.enum(["autosave", "save"]).default("save"),
  })
  .strict()
  .refine((v) => v.title !== undefined || v.slug !== undefined || v.content !== undefined, {
    message: "nothing_to_change",
  });
export type UpdateContentInput = z.infer<typeof updateContentSchema>;

export const revisionSchema = z.object({ revision: z.number().int().min(1) }).strict();
export type RevisionInput = z.infer<typeof revisionSchema>;

export const scheduleContentSchema = z
  .object({ revision: z.number().int().min(1), scheduledFor: z.iso.datetime({ offset: true }) })
  .strict();
export type ScheduleContentInput = z.infer<typeof scheduleContentSchema>;

export const listContentQuerySchema = z
  .object({
    type: contentTypeSchema.optional(),
    state: contentStateSchema.optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    before: z.coerce.date().optional(),
  })
  .strict();
export type ListContentQuery = z.infer<typeof listContentQuerySchema>;

/** How many versions of an item are kept (FR-CNT-06: at least 20). */
export const CONTENT_VERSIONS_KEPT = 20;
/** Days an item stays in Trash before it is removed for good (FR-CNT-11, BR-05; proposed). */
export const TRASH_RETENTION_DAYS = 30;
