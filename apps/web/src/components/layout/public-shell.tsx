import type { ReactNode } from "react";
import { loadSite } from "../../lib/public-site";
import { SiteFooter } from "./site-footer";
import { SiteHeader } from "./site-header";

// Header, main landmark and footer of the public website. The sign-in screens use their own shell.
export async function PublicShell({ children }: { children: ReactNode }) {
  const site = await loadSite();
  return (
    <>
      <SiteHeader site={site} />
      <main id="main" className="flex-1">
        {children}
      </main>
      <SiteFooter site={site} />
    </>
  );
}
