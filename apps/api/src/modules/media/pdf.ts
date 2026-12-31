import { AppError } from "../../lib/errors.js";

/**
 * Words that mark a PDF as able to run code or open things by itself. They are looked for in the
 * file as it is. A PDF that hides them inside compressed parts is not caught here: that is why
 * documents are never opened by the server and are served from the storage provider's own address
 * (apps/api/CLAUDE.md, media module). Matches whole PDF names: "/JS" must not match "/JSON".
 */
const ACTIVE = [
  /\/JavaScript\b/,
  /\/JS\b(?![A-Za-z])/,
  /\/Launch\b/,
  /\/EmbeddedFile\b/,
  /\/RichMedia\b/,
  /\/XFA\b/,
  /\/SubmitForm\b/,
  /\/ImportData\b/,
];

export function checkPdf(buffer: Buffer): void {
  if (buffer.subarray(0, 5).toString("latin1") !== "%PDF-") {
    throw new AppError(422, "invalid_pdf", "That PDF could not be read.");
  }
  const text = buffer.toString("latin1");
  if (ACTIVE.some((pattern) => pattern.test(text))) {
    throw new AppError(
      422,
      "pdf_rejected",
      "That PDF contains scripts or embedded files, which are not accepted. Save a plain copy and try again.",
    );
  }
}
