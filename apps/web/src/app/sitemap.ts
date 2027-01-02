import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { listPublicItems, type PublicItem } from "../lib/api/public";
import { sitemapEntries } from "../lib/sitemap-entries";

const MAX_PAGES = 20;

async function listAll(type: "PAGE" | "SERVICE" | "PROJECT"): Promise<PublicItem[]> {
  const items: PublicItem[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const list = await listPublicItems(type, { limit: 100, cursor });
    items.push(...list.items);
    if (!list.nextCursor) break;
    cursor = list.nextCursor;
  }
  return items;
}

// Published pages, services and projects only (SEO-02). Built when asked, so it is never stale
// and never built without the API. The list pages for services and portfolio are added with them.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  try {
    const lists = await Promise.all((["PAGE", "SERVICE", "PROJECT"] as const).map(listAll));
    return sitemapEntries(lists.flat());
  } catch {
    return [];
  }
}
