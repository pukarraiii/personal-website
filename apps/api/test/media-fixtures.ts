import { crc32 } from "node:zlib";
import sharp from "sharp";

// Files made for the tests: real pictures built with sharp, and hostile files built by hand.

const solid = (width: number, height: number, background = "#3366cc") =>
  sharp({ create: { width, height, channels: 3, background } });

export const jpeg = (width = 800, height = 600) => solid(width, height).jpeg().toBuffer();
export const png = (width = 200, height = 100) => solid(width, height).png().toBuffer();
export const webp = (width = 200, height = 100) => solid(width, height).webp().toBuffer();
export const avif = (width = 64, height = 64) => solid(width, height).avif().toBuffer();
export const staticGif = (width = 40, height = 40) => solid(width, height).gif().toBuffer();

/** A photograph that carries where it was taken and with what (FR-MED-08, AC-MED-2). */
export async function jpegWithLocation(width = 800, height = 600, orientation = "1") {
  const turned = await sharp(await jpeg(width, height))
    .withMetadata({ orientation: Number(orientation) })
    .toBuffer();
  return sharp(turned)
    .withExif({
      IFD0: { Make: "TestCam", Model: "T-1000" },
      IFD3: {
        GPSLatitudeRef: "N",
        GPSLatitude: "27/1 42/1 0/1",
        GPSLongitudeRef: "E",
        GPSLongitude: "85/1 19/1 0/1",
      },
    })
    .toBuffer();
}

/** Two frames, so it is an animation. */
export async function animatedGif() {
  const frame = (background: string) => solid(8, 8, background).raw().toBuffer();
  const raw = Buffer.concat([await frame("#ff0000"), await frame("#00ff00")]);
  return sharp(raw, { raw: { width: 8, height: 16, channels: 3, pageHeight: 8 } })
    .gif({ loop: 0, delay: [100, 100] })
    .toBuffer();
}

/** A tiny PNG whose header claims a huge size: a decompression bomb. */
export async function pixelBomb(side = 60_000) {
  const real = await png(4, 4);
  const bomb = Buffer.from(real);
  // IHDR data starts at byte 16: width, height (4 bytes each). Its CRC follows 13 bytes later.
  bomb.writeUInt32BE(side, 16);
  bomb.writeUInt32BE(side, 20);
  bomb.writeUInt32BE(crc32(bomb.subarray(12, 29)), 29);
  return bomb;
}

/** A real PNG followed by padding: passes the type check, so the size rule is what stops it. */
export async function paddedPng(totalBytes: number) {
  const real = await png(8, 8);
  return Buffer.concat([real, Buffer.alloc(Math.max(0, totalBytes - real.length))]);
}

export const textFile = () => Buffer.from("This is just a note, not a picture.\n");
/** A Windows program: starts with "MZ". */
export const programFile = () => Buffer.concat([Buffer.from("MZ"), Buffer.alloc(200, 1)]);
/** A picture header followed by a script, to see that nothing but pixels survives. */
export async function polyglot() {
  return Buffer.concat([await jpeg(100, 100), Buffer.from('<script>alert("x")</script>')]);
}

export const pdf = () =>
  Buffer.from(
    "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n" +
      "3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n",
  );
export const pdfWithScript = () =>
  Buffer.from(
    "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R/OpenAction<</S/JavaScript/JS(app.alert(1))>>>>endobj\n%%EOF\n",
  );

export const SAFE_SVG =
  '<?xml version="1.0" encoding="UTF-8"?>\n<!-- made by a drawing program -->\n' +
  '<svg viewBox="0 0 120 80" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">' +
  '<title>A blue box</title><defs><linearGradient id="g"><stop offset="0" stop-color="#36c"/><stop offset="1" stop-color="#fff"/></linearGradient></defs>' +
  '<rect x="10" y="10" width="100" height="60" fill="url(#g)" stroke="#000"/>' +
  '<use xlink:href="#g"/><path d="M0 0L10 10" transform="rotate(5)"/>' +
  '<text x="5" y="5" font-size="8">Hello &amp; welcome</text></svg>';
