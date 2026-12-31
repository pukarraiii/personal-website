import { z } from "zod";

// The media library (FR-MED-*). One definition for web and API.

export const MEDIA_KINDS = ["IMAGE", "VECTOR", "DOCUMENT"] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];
export const mediaKindSchema = z.enum(MEDIA_KINDS);

/** FR-MED-02: what can be uploaded, by the type found in the file's own content (FR-MED-04). */
export const ACCEPTED_MEDIA_TYPES: Record<string, MediaKind> = {
  "image/jpeg": "IMAGE",
  "image/png": "IMAGE",
  "image/webp": "IMAGE",
  "image/avif": "IMAGE",
  "image/gif": "IMAGE",
  "image/svg+xml": "VECTOR",
  "application/pdf": "DOCUMENT",
};

/** For the file chooser's `accept` and for plain-language messages. */
export const ACCEPTED_MEDIA_LABEL = "JPEG, PNG, WebP, AVIF, GIF, SVG or PDF";

/** Field limits (FR-MED content fields: title up to 100 characters). */
export const MEDIA_TITLE_MAX = 100;
export const MEDIA_ALT_MAX = 500;
export const MEDIA_CAPTION_MAX = 500;

const blankToNull = (value: unknown) => {
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
};
const optionalText = (max: number) =>
  z.preprocess(blankToNull, z.string().max(max, "too_long").nullable());

/** Form fields send "true" and "false" as text. */
const flag = z.preprocess(
  (value) => (value === "true" ? true : value === "false" ? false : value),
  z.boolean(),
);

/** What the Owner can say about an item (everything except the file itself). */
export const mediaDetailsSchema = z
  .object({
    title: optionalText(MEDIA_TITLE_MAX),
    altText: optionalText(MEDIA_ALT_MAX),
    caption: optionalText(MEDIA_CAPTION_MAX),
    decorative: flag,
  })
  .strict();
export type MediaDetailsInput = z.infer<typeof mediaDetailsSchema>;

/** Upload form fields: all optional (alternative text is needed only before public use). */
export const uploadDetailsSchema = z
  .object({
    title: optionalText(MEDIA_TITLE_MAX).optional(),
    altText: optionalText(MEDIA_ALT_MAX).optional(),
    caption: optionalText(MEDIA_CAPTION_MAX).optional(),
    decorative: flag.optional(),
  })
  .strict();
export type UploadDetailsInput = z.infer<typeof uploadDetailsSchema>;

export const updateMediaSchema = mediaDetailsSchema
  .partial()
  .refine((v) => Object.values(v).some((x) => x !== undefined), { message: "nothing_to_change" });
export type UpdateMediaInput = z.infer<typeof updateMediaSchema>;

export const listMediaQuerySchema = z
  .object({
    q: z.string().trim().max(100).optional(),
    kind: mediaKindSchema.optional(),
    limit: z.coerce.number().int().min(1).max(100).default(24),
    before: z.coerce.date().optional(),
  })
  .strict();
export type ListMediaQuery = z.infer<typeof listMediaQuerySchema>;

// ---------- Where media is used (FR-MED-09) ----------

/**
 * Saved content refers to a library item with an object `{ "mediaId": "<uuid>" }` anywhere in its
 * data. One convention, so usage can be found and publishing can check alternative text.
 */
export const MEDIA_REF_KEY = "mediaId";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function findMediaRefs(value: unknown, depth = 0): { id: string; path: string }[] {
  const found: { id: string; path: string }[] = [];
  const walk = (node: unknown, path: string, level: number) => {
    if (level > 20 || node === null || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach((item, index) => walk(item, `${path}[${index}]`, level + 1));
      return;
    }
    for (const [key, child] of Object.entries(node as Record<string, unknown>)) {
      const here = path ? `${path}.${key}` : key;
      if (key === MEDIA_REF_KEY && typeof child === "string" && UUID.test(child)) {
        found.push({ id: child.toLowerCase(), path: here });
      } else {
        walk(child, here, level + 1);
      }
    }
  };
  walk(value, "", depth);
  return found;
}

export const MEDIA_ID_PATTERN = UUID;
