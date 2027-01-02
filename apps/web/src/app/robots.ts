import type { MetadataRoute } from "next";
import { absoluteUrl } from "../lib/seo";

// The Dashboard and sign-in are never for search engines; everything the Owner publishes is
// allowed (a page the Owner marks "do not list" carries its own noindex).
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: ["/admin", "/sign-in", "/api", "/maintenance"] },
    ],
    sitemap: absoluteUrl("/sitemap.xml"),
  };
}
