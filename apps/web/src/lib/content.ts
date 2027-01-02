import type { ContentType } from "@app/shared";

// What the content routes return, as the Dashboard uses it (FR-CNT-*). The API owns the rules.
export type ContentState = "DRAFT" | "SCHEDULED" | "PUBLISHED" | "UNPUBLISHED" | "TRASH";

export interface ContentItem {
  id: string;
  type: ContentType;
  title: string;
  slug: string;
  state: ContentState;
  content: Record<string, unknown>;
  revision: number;
  scheduledFor: string | null;
  publishedAt: string | null;
  trashedAt: string | null;
  publicPath: string | null;
  hasDraftChanges: boolean;
  /** The locked Home page. */
  system: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ContentVersionRow {
  number: number;
  title: string;
  slug: string;
  reason: string;
  authorId: string | null;
  createdAt: string;
}

export const CONTENT_PAGE_SIZE = 50;

/** The types that have an editor screen so far. Each editor PR adds its type here and in `editors.tsx`. */
export const EDITABLE_TYPES: readonly ContentType[] = [
  "PROJECT",
  "SERVICE",
  "TESTIMONIAL",
  "PROFILE_ENTRY",
  "PAGE",
];

/** The Nepal offset has no daylight saving, so a fixed +05:45 is safe (DR-03, FR-CNT-05). */
const NEPAL_OFFSET = "+05:45";

/** "2027-01-05T10:30" typed in Nepal time, as a UTC instant for the API. */
export function nepalLocalToIso(local: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) return null;
  const date = new Date(`${local}:00${NEPAL_OFFSET}`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** A UTC instant as "YYYY-MM-DDTHH:mm" in Nepal time, for a date-time field. */
export function isoToNepalLocal(iso: string): string {
  const date = new Date(new Date(iso).getTime() + (5 * 60 + 45) * 60_000);
  return date.toISOString().slice(0, 16);
}

/** The ordinary word for a type in the URL, e.g. "page" or "profile-entry". */
export { contentTypeFromParam, contentTypeToParam } from "@app/shared";
