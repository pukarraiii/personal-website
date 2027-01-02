import type { PublicItem } from "./api/public";
import { absoluteUrl } from "./seo";

export interface SitemapEntry {
  url: string;
  lastModified?: Date;
}

/** Published pages a search engine may list: not the ones marked "do not list", none without an address. */
export function sitemapEntries(items: PublicItem[]): SitemapEntry[] {
  const seen = new Set<string>();
  const entries: SitemapEntry[] = [];
  for (const item of items) {
    const seo = (item.content as { seo?: { noindex?: boolean } } | null)?.seo;
    if (!item.path || seo?.noindex || seen.has(item.path)) continue;
    seen.add(item.path);
    entries.push({
      url: absoluteUrl(item.path),
      ...(item.publishedAt ? { lastModified: new Date(item.publishedAt) } : {}),
    });
  }
  return entries;
}
