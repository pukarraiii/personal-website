import "server-only";
import { connection } from "next/server";
import { getPublicMenus, getPublicSettings } from "./api/public";
import { toSiteInfo, type SiteInfo } from "./site-info";

export type { SiteInfo } from "./site-info";

/**
 * What the header, footer and metadata need. `connection()` keeps the page from being prepared at
 * build time, when the API is not running: the data itself is still cached by tag. If the API is
 * down the frame degrades to the site name and a home link rather than failing the page.
 */
export async function loadSite(): Promise<SiteInfo> {
  await connection();
  const [settings, menus] = await Promise.all([
    getPublicSettings().catch(() => null),
    getPublicMenus().catch(() => null),
  ]);
  return toSiteInfo(settings, menus);
}
