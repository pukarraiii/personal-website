import {
  findMediaRefs,
  isReservedSlug,
  slugSchema,
  type ContentType,
  type MediaKind,
} from "@app/shared";

export interface PublishCandidate {
  type: ContentType;
  title: string;
  slug: string;
  content: unknown;
  /** The locked Home page keeps its reserved address. */
  system?: boolean;
}

/**
 * FR-CNT-10: what must be filled in before an item can go live. Returns the problems by field
 * (empty means it may be published). Each content type adds its own required fields and alt-text
 * checks with its editor (Phase 4); the rules every type shares are here.
 */
export type MediaStatus = Map<string, { kind: MediaKind; ready: boolean }>;

export function publishProblems(
  item: PublishCandidate,
  media: MediaStatus = new Map(),
): Record<string, string[]> {
  const problems: Record<string, string[]> = {};
  const add = (field: string, code: string) => {
    (problems[field] ??= []).push(code);
  };
  if (!item.title.trim()) add("title", "required");
  if (!slugSchema.safeParse(item.slug).success) add("slug", "invalid");
  else if (!item.system && isReservedSlug(item.type, item.slug)) add("slug", "reserved");
  // FR-MED-07, FR-CNT-10: every library item used must exist, and a picture needs alternative text
  // (or to be marked decorative) before it can be shown to visitors. The field is the path inside
  // the content, e.g. "content.image".
  for (const ref of findMediaRefs(item.content)) {
    const found = media.get(ref.id);
    // A picture inside rich text is reported against its field ("content.description").
    const where = (ref.path.split(".content[")[0] ?? "").replace(/\.?mediaId$/, "");
    const field = where ? `content.${where}` : "content";
    if (!found) add(field, "media_missing");
    else if (!found.ready) add(field, "media_alt_missing");
  }
  return problems;
}
