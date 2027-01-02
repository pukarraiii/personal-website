import type { PublicMedia } from "../../lib/api/public";

/**
 * A library picture with the widths the API made (srcset), its size (no layout shift) and the
 * Owner's alternative text (empty when marked decorative). Plain <img>: the files are already
 * resized by the API and served by the storage provider.
 */
export function Picture({
  media,
  sizes = "100vw",
  priority = false,
  className,
}: {
  media: PublicMedia;
  sizes?: string;
  /** True for the picture at the top of the page; everything else loads when it is near. */
  priority?: boolean;
  className?: string;
}) {
  const widths = media.files
    .filter((file) => file.mimeType.startsWith("image/") && file.width > 0)
    .sort((a, b) => a.width - b.width);
  const srcSet =
    widths.length > 1 ? widths.map((f) => `${f.url} ${f.width}w`).join(", ") : undefined;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- already resized by the API
    <img
      src={media.url}
      {...(srcSet ? { srcSet, sizes } : {})}
      alt={media.decorative ? "" : (media.alt ?? "")}
      {...(media.width ? { width: media.width } : {})}
      {...(media.height ? { height: media.height } : {})}
      loading={priority ? "eager" : "lazy"}
      decoding="async"
      {...(priority ? { fetchPriority: "high" as const } : {})}
      {...(className ? { className } : {})}
    />
  );
}
