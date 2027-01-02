import type { Metadata } from "next";
import type { ReactNode } from "react";
import { PublicShell } from "../../components/layout/public-shell";
import { loadSite } from "../../lib/public-site";
import { siteUrl } from "../../lib/seo";

// Every public page shares the frame and the site name in titles ("Page | Name").
export async function generateMetadata(): Promise<Metadata> {
  const site = await loadSite();
  return {
    metadataBase: new URL(siteUrl()),
    title: { default: site.name, template: `%s | ${site.name}` },
    openGraph: { siteName: site.name },
  };
}

export default function PublicLayout({ children }: { children: ReactNode }) {
  return <PublicShell>{children}</PublicShell>;
}
