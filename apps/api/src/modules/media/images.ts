import sharp, { type Sharp } from "sharp";
import { MEDIA_POLICY } from "../../config/media.js";
import { AppError } from "../../lib/errors.js";

export interface ProcessedFile {
  role: "original" | "variant";
  mimeType: string;
  extension: string;
  width: number;
  buffer: Buffer;
}

export interface ProcessedImage {
  width: number;
  height: number;
  files: ProcessedFile[];
}

const invalid = () =>
  new AppError(
    422,
    "invalid_image",
    "That image could not be read. It may be damaged. Try saving it again.",
  );

/**
 * FR-MED-06, FR-MED-08: decodes the picture and builds it again. Re-encoding drops everything that
 * was attached to it (location, camera and device details) after the rotation is applied, so only
 * the pixels are kept. Makes WebP copies for different screens, never larger than the original,
 * and a cleaned copy in the original format as the fallback.
 */
export async function processImage(buffer: Buffer, mime: string): Promise<ProcessedImage> {
  const options = { limitInputPixels: MEDIA_POLICY.maxPixels, failOn: "error" as const };
  try {
    if (mime === "image/gif") {
      const meta = await sharp(buffer, { ...options, animated: true }).metadata();
      if ((meta.pages ?? 1) > 1) {
        // An animation keeps its frames: cleaned and re-encoded, without extra sizes.
        const gif = await sharp(buffer, { ...options, animated: true })
          .gif()
          .toBuffer();
        return {
          width: meta.width ?? 0,
          height: meta.pageHeight ?? meta.height ?? 0,
          files: [
            {
              role: "original",
              mimeType: "image/gif",
              extension: "gif",
              width: meta.width ?? 0,
              buffer: gif,
            },
          ],
        };
      }
    }

    const base = () => sharp(buffer, options).rotate();
    const { data: original, info } = await encodeOriginal(base(), mime);
    const files: ProcessedFile[] = [
      {
        role: "original",
        mimeType: mime,
        extension: extensionOf(mime),
        width: info.width,
        buffer: original,
      },
    ];
    for (const width of variantWidths(info.width)) {
      const webp = await base()
        .resize({ width, withoutEnlargement: true })
        .webp({ quality: MEDIA_POLICY.webpQuality })
        .toBuffer();
      files.push({
        role: "variant",
        mimeType: "image/webp",
        extension: "webp",
        width,
        buffer: webp,
      });
    }
    return { width: info.width, height: info.height, files };
  } catch (err) {
    if (err instanceof AppError) throw err;
    const message = err instanceof Error ? err.message : "";
    if (/pixel limit|exceeds/i.test(message)) {
      throw new AppError(
        422,
        "image_too_large",
        "That picture has too many pixels. Make it smaller and try again.",
      );
    }
    throw invalid();
  }
}

function encodeOriginal(image: Sharp, mime: string) {
  switch (mime) {
    case "image/jpeg":
      return image.jpeg({ quality: 90, mozjpeg: true }).toBuffer({ resolveWithObject: true });
    case "image/png":
      return image.png({ compressionLevel: 9 }).toBuffer({ resolveWithObject: true });
    case "image/webp":
      return image.webp({ quality: 90 }).toBuffer({ resolveWithObject: true });
    case "image/avif":
      return image.avif({ quality: 60, effort: 4 }).toBuffer({ resolveWithObject: true });
    default:
      return image.gif().toBuffer({ resolveWithObject: true });
  }
}

function extensionOf(mime: string): string {
  return (
    {
      "image/jpeg": "jpg",
      "image/png": "png",
      "image/webp": "webp",
      "image/avif": "avif",
      "image/gif": "gif",
    }[mime] ?? "bin"
  );
}

/** The configured widths below the original, plus the original's own width (capped at the largest). */
function variantWidths(width: number): number[] {
  const largest = Math.max(...MEDIA_POLICY.variantWidths);
  const widths: number[] = MEDIA_POLICY.variantWidths.filter((w) => w < width);
  widths.push(Math.min(width, largest));
  return [...new Set(widths)].sort((a, b) => a - b);
}
