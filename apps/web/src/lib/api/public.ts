import "server-only";
import type { ContentType, SettingValues } from "@app/shared";
import { contentTypeToParam } from "@app/shared";
import { API_BASE_URL, API_PREFIX } from "./config";

// The one place the public site reads the API (web CLAUDE.md, rule 3). Every call is cached with
// tags that match what the API refreshes after a change (NFR-PER-07) and a short lifetime as a
// fallback in case a refresh call is lost. The API decides what is public; this only reads it.

const DEFAULT_REVALIDATE_SECONDS = 60;

/** Seconds a cached answer may be reused when no refresh call arrives. */
export function revalidateSeconds(): number {
  const value = Number(process.env["PUBLIC_REVALIDATE_SECONDS"]);
  return Number.isFinite(value) && value >= 1 ? Math.floor(value) : DEFAULT_REVALIDATE_SECONDS;
}

export class PublicApiError extends Error {
  constructor(
    readonly status: number,
    path: string,
  ) {
    super(`Public API ${path} answered ${status}`);
  }
}

async function publicGet<T>(path: string, tags: string[]): Promise<T | null> {
  const res = await fetch(`${API_BASE_URL}${API_PREFIX}/public${path}`, {
    next: { tags, revalidate: revalidateSeconds() },
    signal: AbortSignal.timeout(8000),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new PublicApiError(res.status, path);
  return (await res.json()) as T;
}

// ---------- shapes (what the public routes return) ----------

export interface PublicMediaFile {
  url: string;
  mimeType: string;
  width: number;
}
export interface PublicMedia {
  id: string;
  kind: "IMAGE" | "VECTOR" | "DOCUMENT";
  mimeType: string;
  url: string;
  width: number | null;
  height: number | null;
  alt: string | null;
  decorative: boolean;
  caption: string | null;
  files: PublicMediaFile[];
}

export interface PublicSettings extends Partial<SettingValues> {
  brand?: { brandMark: PublicMedia | null; siteIcon: PublicMedia | null };
}

export interface PublicMenuEntry {
  label: string;
  path: string;
  external: boolean;
}
export interface PublicMenus {
  primary: PublicMenuEntry[];
  footer: PublicMenuEntry[];
}

export interface PublicItem<Fields = Record<string, unknown>> {
  type: ContentType;
  title: string;
  slug: string;
  content: Fields;
  publishedAt: string | null;
  path: string | null;
}
export interface PublicList<Fields = Record<string, unknown>> {
  items: PublicItem<Fields>[];
  nextCursor: string | null;
}

export interface PublicTaxonomy {
  categories: { id: string; name: string; slug: string; projects: number }[];
  tags: { id: string; name: string; slug: string; projects: number }[];
}

// ---------- reads ----------

export async function getPublicSettings(): Promise<PublicSettings | null> {
  const found = await publicGet<{ settings: PublicSettings }>("/settings", ["settings", "media"]);
  return found?.settings ?? null;
}
export const getPublicMenus = () => publicGet<PublicMenus>("/menus", ["menus", "content"]);

export const getPublicItem = <Fields = Record<string, unknown>>(type: ContentType, slug: string) =>
  publicGet<PublicItem<Fields>>(
    `/content/${contentTypeToParam(type)}/${encodeURIComponent(slug)}`,
    [
      "content",
      `content:${contentTypeToParam(type)}`,
      `content:${contentTypeToParam(type)}:${slug}`,
    ],
  );

export async function listPublicItems<Fields = Record<string, unknown>>(
  type: ContentType,
  query: Record<string, string | number | undefined> = {},
): Promise<PublicList<Fields>> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  const suffix = params.size ? `?${params.toString()}` : "";
  const found = await publicGet<PublicList<Fields>>(
    `/content/${contentTypeToParam(type)}${suffix}`,
    ["content", `content:${contentTypeToParam(type)}`],
  );
  return found ?? { items: [], nextCursor: null };
}

/** Pictures for one page in a single request (the API allows 50 at a time). */
export async function getPublicMedia(ids: string[]): Promise<Map<string, PublicMedia>> {
  const unique = [...new Set(ids)].slice(0, 50);
  if (unique.length === 0) return new Map();
  const found = await publicGet<{ items: PublicMedia[] }>(`/media?ids=${unique.join(",")}`, [
    "media",
  ]);
  return new Map((found?.items ?? []).map((item) => [item.id, item]));
}

export const getPublicTaxonomy = () => publicGet<PublicTaxonomy>("/taxonomy", ["taxonomy"]);

/** Where a former address now lives (BR-06), or null when nobody redirects it. */
export async function findRedirect(path: string): Promise<string | null> {
  const found = await publicGet<{ toPath: string }>(`/redirects?path=${encodeURIComponent(path)}`, [
    "content",
  ]);
  return found?.toPath ?? null;
}
