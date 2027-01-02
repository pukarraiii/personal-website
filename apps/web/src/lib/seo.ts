import type { Metadata } from "next";
import type { PublicMedia } from "./api/public";

// Search and sharing details (SEO-01..04, DSC). The Owner's own words win; the documented
// defaults fill the gaps. Nothing here invents content.

const FALLBACK_SITE_URL = "http://localhost:3000";

export function siteUrl(): string {
  return (process.env["NEXT_PUBLIC_SITE_URL"] ?? FALLBACK_SITE_URL).replace(/\/+$/, "");
}

/** The full address of a site path, for canonical links, cards and the sitemap. */
export function absoluteUrl(path: string): string {
  return `${siteUrl()}${path.startsWith("/") ? path : `/${path}`}`;
}

export interface PageSeo {
  /** The Owner's search title, else the page's own title. */
  title: string;
  description?: string | null | undefined;
  path: string;
  siteName: string;
  image?: PublicMedia | null | undefined;
  noindex?: boolean | undefined;
  /** "website" for the home page, "article" for a detail page. */
  kind?: "website" | "article";
}

export function buildMetadata(seo: PageSeo): Metadata {
  const url = absoluteUrl(seo.path);
  const description = seo.description?.trim() || undefined;
  const images = seo.image
    ? [
        {
          url: seo.image.url,
          ...(seo.image.width ? { width: seo.image.width } : {}),
          ...(seo.image.height ? { height: seo.image.height } : {}),
          alt: seo.image.alt ?? "",
        },
      ]
    : undefined;
  return {
    title: seo.title,
    ...(description ? { description } : {}),
    alternates: { canonical: url },
    openGraph: {
      type: seo.kind ?? "website",
      url,
      title: seo.title,
      siteName: seo.siteName,
      ...(description ? { description } : {}),
      ...(images ? { images } : {}),
    },
    twitter: {
      card: images ? "summary_large_image" : "summary",
      title: seo.title,
      ...(description ? { description } : {}),
      ...(images ? { images: images.map((i) => i.url) } : {}),
    },
    ...(seo.noindex ? { robots: { index: false, follow: false } } : {}),
  };
}

// ---------- structured data (JSON-LD) ----------

export type JsonLd = Record<string, unknown>;

export function personJsonLd(input: {
  name: string;
  url: string;
  sameAs?: string[];
  email?: string | null;
  telephone?: string | null;
  address?: string | null;
}): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "Person",
    name: input.name,
    url: input.url,
    ...(input.sameAs?.length ? { sameAs: input.sameAs } : {}),
    ...(input.email ? { email: input.email } : {}),
    ...(input.telephone ? { telephone: input.telephone } : {}),
    ...(input.address ? { address: input.address } : {}),
  };
}

export function breadcrumbJsonLd(trail: { name: string; path: string }[]): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: trail.map((step, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: step.name,
      item: absoluteUrl(step.path),
    })),
  };
}

/**
 * JSON for a script tag. "<" is escaped so text from the Owner can never close the tag early.
 * This is our own serialised object, not untrusted HTML.
 */
export function serializeJsonLd(data: JsonLd): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
