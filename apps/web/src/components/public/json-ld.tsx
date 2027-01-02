import { serializeJsonLd, type JsonLd as JsonLdData } from "../../lib/seo";

/** Structured data for search engines (SEO). Our own serialised object, with "<" escaped. */
export function JsonLd({ data }: { data: JsonLdData }) {
  return (
    <script
      type="application/ld+json"
      // JSON we built ourselves, with "<" escaped in serializeJsonLd.
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }}
    />
  );
}
