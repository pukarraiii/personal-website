import { isReservedSlug, slugSchema, type ContentType } from "@app/shared";

export interface PublishCandidate {
  type: ContentType;
  title: string;
  slug: string;
  content: unknown;
}

/**
 * FR-CNT-10: what must be filled in before an item can go live. Returns the problems by field
 * (empty means it may be published). Each content type adds its own required fields and alt-text
 * checks with its editor (Phase 4); the rules every type shares are here.
 */
export function publishProblems(item: PublishCandidate): Record<string, string[]> {
  const problems: Record<string, string[]> = {};
  const add = (field: string, code: string) => {
    (problems[field] ??= []).push(code);
  };
  if (!item.title.trim()) add("title", "required");
  if (!slugSchema.safeParse(item.slug).success) add("slug", "invalid");
  else if (isReservedSlug(item.type, item.slug)) add("slug", "reserved");
  return problems;
}
