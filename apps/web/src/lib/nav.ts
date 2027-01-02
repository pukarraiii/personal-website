/**
 * Whether a menu entry is the page being shown (NAV-03). The Home entry only matches "/"; any
 * other entry also matches the pages below it, so "Services" stays marked on a service page.
 */
export function isCurrentPath(entryPath: string, pathname: string): boolean {
  if (/^https?:/i.test(entryPath)) return false;
  const entry = entryPath.replace(/\/+$/, "") || "/";
  const here = pathname.replace(/\/+$/, "") || "/";
  if (entry === "/") return here === "/";
  return here === entry || here.startsWith(`${entry}/`);
}

/** A menu target the browser should open as another site (no opener, NAV-07). */
export const isExternalPath = (path: string) => /^https:\/\//i.test(path);
