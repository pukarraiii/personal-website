import { ACCEPTED_MEDIA_LABEL, ACCEPTED_MEDIA_TYPES, type MediaKind } from "@app/shared";
import { fileTypeFromBuffer } from "file-type";
import { AppError } from "../../lib/errors.js";

export interface Detected {
  kind: MediaKind;
  mime: string;
}

export const unsupportedType = () =>
  new AppError(
    415,
    "unsupported_type",
    `That file type is not accepted. Use ${ACCEPTED_MEDIA_LABEL}.`,
  );

/**
 * FR-MED-04: the type comes from what is inside the file. The name and the type the browser
 * claimed are never consulted, so a program renamed to ".jpg" is refused.
 */
export async function detectType(buffer: Buffer): Promise<Detected> {
  const found = await fileTypeFromBuffer(buffer);
  if (found) {
    const kind = ACCEPTED_MEDIA_TYPES[found.mime];
    if (kind) return { kind, mime: found.mime };
    // SVG is XML, so it is recognised as XML; the check below decides whether it is a drawing.
    if (found.mime !== "application/xml") throw unsupportedType();
  }
  // SVG is text, so it has no signature: it must look like an XML document with an <svg> root.
  // The sanitiser makes the real decision; this only routes the file to it.
  const head = buffer
    .subarray(0, 4096)
    .toString("utf8")
    .replace(/^\uFEFF/, "")
    .trimStart();
  if (head.startsWith("<") && /<svg[\s>/]/i.test(head)) {
    return { kind: ACCEPTED_MEDIA_TYPES["image/svg+xml"]!, mime: "image/svg+xml" };
  }
  throw unsupportedType();
}
