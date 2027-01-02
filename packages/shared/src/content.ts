import { linkTargetSchema } from "./fields/content-fields.js";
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
  if (type === "PAGE" && slug === HOME_SLUG) return "/";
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
/** The locked Home page (FR-HOM-10). */
export const HOME_SLUG = "home";
const SLUG_PATTERN = /^[\p{L}\p{N}\p{M}]+(?:-[\p{L}\p{N}\p{M}]+)*$/u;

/** Slugs of custom pages sit at the site root, so they must not collide with a real route. */
export const RESERVED_PAGE_SLUGS: readonly string[] = [
  "admin",
  "api",
  "home",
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
    /** FR-CNT-12: words in the title. */
    q: z.string().trim().max(100).optional(),
    /** FR-CNT-12: only projects in this category. */
    categoryId: z.uuid().optional(),
    sort: z.enum(["updated", "title", "published", "order"]).default("updated"),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    before: z.coerce.date().optional(),
  })
  .strict();
export type ListContentQuery = z.infer<typeof listContentQuerySchema>;

// ---------- What visitors may ask of the public lists (FR-SVC-07, FR-PRJ-02, FR-PRJ-03, FR-HOM-05) ----------

/** The public list of one type: filters by id (the web app looks a slug up in /public/taxonomy), paging by offset. */
export const publicListQuerySchema = z
  .object({
    categoryId: z.uuid().optional(),
    tagId: z.uuid().optional(),
    audience: z.enum(["SME", "INDIVIDUAL", "ORGANISATION"]).optional(),
    /** Only these items, in the Owner's order (featured lists, related items). */
    ids: z
      .string()
      .max(50 * 37)
      .transform((value) => value.split(",").filter(Boolean))
      .pipe(z.array(z.uuid()).max(50))
      .optional(),
    limit: z.coerce.number().int().min(1).max(100).default(100),
    /** Where the last page ended: the number of items already seen. */
    cursor: z.coerce.number().int().min(0).max(100_000).default(0),
  })
  .strict();
export type PublicListQuery = z.infer<typeof publicListQuerySchema>;

/** A batch of library items for one page (FR-MED-*): at most 50 ids. */
export const publicMediaQuerySchema = z
  .object({
    ids: z
      .string()
      .min(1)
      .max(50 * 37)
      .transform((value) => value.split(",").filter(Boolean))
      .pipe(z.array(z.uuid()).min(1).max(50)),
  })
  .strict();

/** How many versions of an item are kept (FR-CNT-06: at least 20). */
export const CONTENT_VERSIONS_KEPT = 20;
/** Days an item stays in Trash before it is removed for good (FR-CNT-11, BR-05; proposed). */
export const TRASH_RETENTION_DAYS = 30;

// ---------- Order, copies and withdrawal (FR-CNT-12, FR-SVM-01, FR-TSM-04) ----------

/** The new order of every live item of one type, first to last (FR-SVM-02, FR-PRM-07, FR-PGM-03). */
export const reorderContentSchema = z
  .object({
    type: contentTypeSchema,
    ids: z
      .array(z.uuid())
      .min(1)
      .max(500)
      .refine((ids) => new Set(ids).size === ids.length, "duplicate"),
  })
  .strict();
export type ReorderContentInput = z.infer<typeof reorderContentSchema>;

// ---------- Categories, tags and menus (FR-PRM-02, 03, 08; FR-PGM-06, FR-NAV-03) ----------

export const TAXONOMY_KINDS = ["categories", "tags"] as const;
export type TaxonomyKind = (typeof TAXONOMY_KINDS)[number];
export const taxonomyKindSchema = z.enum(TAXONOMY_KINDS);

export const taxonomyNameSchema = z
  .object({ name: z.string().trim().min(1, "required").max(50, "too_long") })
  .strict();
export const mergeTaxonomySchema = z.object({ intoId: z.uuid() }).strict();
/** Deleting something in use needs a replacement, or a clear yes to remove it from the projects (FR-PRM-08). */
export const deleteTaxonomySchema = z
  .object({ replacementId: z.uuid().optional(), confirmRemoval: z.boolean().optional() })
  .strict();

export const MENU_KINDS = ["PRIMARY", "FOOTER"] as const;
export type MenuKindName = (typeof MENU_KINDS)[number];
export const menuKindSchema = z.enum(MENU_KINDS);
export const MENU_LABEL_MAX = 30;

/** An entry points at a content item, or at an address (a page on this site or a secure outside address). */
export const menuEntrySchema = z
  .object({
    menu: menuKindSchema,
    label: z.string().trim().min(1, "required").max(MENU_LABEL_MAX, "too_long"),
    contentId: z.uuid().optional(),
    url: linkTargetSchema.optional(),
    visible: z.boolean().default(true),
  })
  .strict()
  .refine((v) => (v.contentId === undefined) !== (v.url === undefined), {
    message: "one_target",
    path: ["url"],
  });
export type MenuEntryInput = z.infer<typeof menuEntrySchema>;

export const updateMenuEntrySchema = z
  .object({
    label: z.string().trim().min(1, "required").max(MENU_LABEL_MAX, "too_long").optional(),
    contentId: z.uuid().nullable().optional(),
    url: linkTargetSchema.nullable().optional(),
    visible: z.boolean().optional(),
  })
  .strict();
export type UpdateMenuEntryInput = z.infer<typeof updateMenuEntrySchema>;

export const reorderMenuSchema = z
  .object({
    menu: menuKindSchema,
    ids: z
      .array(z.uuid())
      .max(100)
      .refine((ids) => new Set(ids).size === ids.length, "duplicate"),
  })
  .strict();

// ---------- Redirects the Owner maintains (FR-SEO-04, BR-06) ----------

/** A path on this site, as typed: starts with "/", no query, no spaces; a trailing slash is dropped. */
const sitePath = z
  .string()
  .trim()
  .min(1, "required")
  .max(300, "too_long")
  .refine((v) => v.startsWith("/") && !v.startsWith("//") && !/[\s\\?#]/.test(v), "invalid")
  .transform((v) => (v.length > 1 ? v.replace(/\/+$/, "") : v));

export const redirectInputSchema = z.object({ from: sitePath, to: sitePath }).strict();
export type RedirectInput = z.infer<typeof redirectInputSchema>;

/** Paths the site itself needs: a redirect from one would break it. */
export function isReservedRedirectSource(path: string): boolean {
  const segments = path.split("/").filter(Boolean);
  if (segments.length === 0) return true;
  if (segments[0] === "admin" || segments[0] === "api") return true;
  return segments.length === 1 && RESERVED_PAGE_SLUGS.includes(segments[0]!);
}
