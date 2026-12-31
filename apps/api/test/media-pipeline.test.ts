import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { detectType } from "../src/modules/media/inspect.js";
import { processImage } from "../src/modules/media/images.js";
import { checkPdf } from "../src/modules/media/pdf.js";
import { sanitizeSvg } from "../src/modules/media/svg.js";
import {
  animatedGif,
  avif,
  jpeg,
  jpegWithLocation,
  pdf,
  pdfWithScript,
  pixelBomb,
  png,
  polyglot,
  programFile,
  SAFE_SVG,
  staticGif,
  textFile,
  webp,
} from "./media-fixtures.js";

describe("the type comes from the content, never the name (FR-MED-04)", () => {
  it("recognises each accepted type", async () => {
    expect(await detectType(await jpeg())).toEqual({ kind: "IMAGE", mime: "image/jpeg" });
    expect((await detectType(await png())).mime).toBe("image/png");
    expect((await detectType(await webp())).mime).toBe("image/webp");
    expect((await detectType(await avif())).mime).toBe("image/avif");
    expect((await detectType(await staticGif())).mime).toBe("image/gif");
    expect(await detectType(pdf())).toEqual({ kind: "DOCUMENT", mime: "application/pdf" });
    expect(await detectType(Buffer.from(SAFE_SVG))).toEqual({
      kind: "VECTOR",
      mime: "image/svg+xml",
    });
  });

  it("refuses text, programs, empty files and files of other kinds", async () => {
    for (const bad of [
      textFile(),
      programFile(),
      Buffer.alloc(0),
      Buffer.from("<html><body>hi</body></html>"),
    ]) {
      await expect(detectType(bad)).rejects.toMatchObject({
        code: "unsupported_type",
        status: 415,
      });
    }
    // A real picture format that is not on the list (here a zip) is refused too.
    const zip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    await expect(detectType(zip)).rejects.toMatchObject({ code: "unsupported_type" });
  });
});

describe("pictures are rebuilt (FR-MED-06, FR-MED-08)", () => {
  it("makes WebP sizes up to the original width, and a cleaned copy in the original format", async () => {
    const result = await processImage(await jpeg(3000, 2000), "image/jpeg");
    const original = result.files.filter((f) => f.role === "original");
    const widths = result.files.filter((f) => f.role === "variant").map((f) => f.width);
    expect(original).toHaveLength(1);
    expect(original[0]).toMatchObject({ mimeType: "image/jpeg", extension: "jpg", width: 3000 });
    expect(widths).toEqual([320, 640, 960, 1280, 1920]);
    expect(result).toMatchObject({ width: 3000, height: 2000 });
    for (const file of result.files.filter((f) => f.role === "variant")) {
      expect(file.mimeType).toBe("image/webp");
      expect((await sharp(file.buffer).metadata()).width).toBe(file.width);
    }
  });

  it("never makes a copy larger than the original", async () => {
    const mid = await processImage(await jpeg(500, 300), "image/jpeg");
    expect(mid.files.filter((f) => f.role === "variant").map((f) => f.width)).toEqual([320, 500]);
    const small = await processImage(await jpeg(200, 100), "image/jpeg");
    expect(small.files.filter((f) => f.role === "variant").map((f) => f.width)).toEqual([200]);
  });

  it("removes location and device details from every copy (AC-MED-2)", async () => {
    const photo = await jpegWithLocation();
    expect((await sharp(photo).metadata()).exif).toBeDefined();
    expect(photo.includes("Exif")).toBe(true);

    const result = await processImage(photo, "image/jpeg");
    for (const file of result.files) {
      const meta = await sharp(file.buffer).metadata();
      expect(meta.exif, `${file.role} ${file.width}`).toBeUndefined();
      expect(file.buffer.includes("Exif")).toBe(false);
      expect(file.buffer.includes("GPS")).toBe(false);
      expect(file.buffer.includes("TestCam")).toBe(false);
    }
  });

  it("applies the rotation before dropping it, so the picture still stands the right way up", async () => {
    const turned = await processImage(await jpegWithLocation(400, 300, "6"), "image/jpeg");
    expect([turned.width, turned.height]).toEqual([300, 400]);
  });

  it("keeps an animated GIF animated", async () => {
    const result = await processImage(await animatedGif(), "image/gif");
    expect(result.files).toHaveLength(1);
    expect((await sharp(result.files[0]!.buffer, { animated: true }).metadata()).pages).toBe(2);
  });

  it("keeps only pixels: a script glued to a picture does not survive", async () => {
    const result = await processImage(await polyglot(), "image/jpeg");
    for (const file of result.files) expect(file.buffer.includes("<script")).toBe(false);
  });

  it("refuses damaged pictures and decompression bombs with a plain message", async () => {
    const whole = await jpeg(400, 400);
    await expect(processImage(whole.subarray(0, 300), "image/jpeg")).rejects.toMatchObject({
      code: "invalid_image",
      status: 422,
    });
    await expect(processImage(await pixelBomb(), "image/png")).rejects.toMatchObject({
      code: "image_too_large",
      status: 422,
    });
  });
});

describe("PDF check", () => {
  it("accepts a plain PDF and refuses ones that can run code or open things", () => {
    expect(() => checkPdf(pdf())).not.toThrow();
    expect(() => checkPdf(pdfWithScript())).toThrow(/scripts or embedded files/);
    for (const word of [
      "/Launch",
      "/EmbeddedFile",
      "/RichMedia",
      "/XFA",
      "/JS (x)",
      "/SubmitForm",
    ]) {
      expect(
        () => checkPdf(Buffer.from(`%PDF-1.4\n1 0 obj<</A ${word}>>endobj\n`)),
        word,
      ).toThrow();
    }
  });
  it("does not mistake a longer name for a dangerous one", () => {
    expect(() =>
      checkPdf(Buffer.from("%PDF-1.4\n1 0 obj<</JSON true/Launched 1>>endobj\n")),
    ).not.toThrow();
  });
  it("refuses a file that does not start like a PDF", () => {
    expect(() => checkPdf(Buffer.from("hello"))).toThrow(/could not be read/);
  });
});

describe("SVG: rebuilt from an allowlist (FR-MED-03)", () => {
  const clean = (input: string) => sanitizeSvg(input).svg;

  it("keeps a normal drawing, with its size, and writes the namespace itself", () => {
    const result = sanitizeSvg(SAFE_SVG);
    expect(result.width).toBe(120);
    expect(result.height).toBe(80);
    expect(result.svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    for (const kept of [
      "<rect",
      'fill="url(#g)"',
      "<linearGradient",
      "A blue box",
      "Hello &amp; welcome",
      'd="M0 0L10 10"',
      'href="#g"',
    ]) {
      expect(result.svg, kept).toContain(kept);
    }
    expect(result.svg).not.toContain("xlink");
    expect(result.svg).not.toContain("made by a drawing program");
  });

  it("is stable: cleaning clean output changes nothing", () => {
    const once = clean(SAFE_SVG);
    expect(clean(once)).toBe(once);
  });

  const attacks: [string, string][] = [
    [
      "a script element",
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><rect width="1" height="1"/></svg>',
    ],
    ["a script in mixed case", "<svg><ScRiPt>alert(1)</ScRiPt></svg>"],
    [
      "a prefixed script",
      '<svg xmlns:s="http://www.w3.org/2000/svg"><s:script>alert(1)</s:script></svg>',
    ],
    ["CDATA around a script", "<svg><script><![CDATA[alert(1)]]></script></svg>"],
    ["onload on the root", '<svg onload="alert(1)"><rect/></svg>'],
    ["onclick on a shape", '<svg><rect width="9" height="9" onclick="alert(1)"/></svg>'],
    ["onmouseover on a path", '<svg><path d="M0 0" onmouseover="alert(1)"/></svg>'],
    ["onerror on an image", '<svg><image href="x" onerror="alert(1)"/></svg>'],
    [
      "a javascript: link",
      '<svg><a xlink:href="javascript:alert(1)"><rect width="9" height="9"/></a></svg>',
    ],
    ["a javascript: href on use", '<svg><use href="javascript:alert(1)"/></svg>'],
    ["an external use", '<svg><use xlink:href="http://evil.example/x.svg#a"/></svg>'],
    [
      "an external image",
      '<svg><image href="http://evil.example/pixel.png" width="1" height="1"/></svg>',
    ],
    ["a data: image", '<svg><image href="data:image/svg+xml;base64,PHN2Zy8+"/></svg>'],
    [
      "foreignObject with HTML",
      '<svg><foreignObject><iframe src="javascript:alert(1)"></iframe></foreignObject></svg>',
    ],
    [
      "an animate that sets a link",
      '<svg><a><animate attributeName="href" values="javascript:alert(1)"/></a></svg>',
    ],
    [
      "a set that adds a handler",
      '<svg><rect><set attributeName="onmouseover" to="alert(1)"/></rect></svg>',
    ],
    [
      "a style that imports",
      "<svg><style>@import url(http://evil.example/x.css);</style><rect/></svg>",
    ],
    [
      "a style with an external url",
      "<svg><style>rect{fill:url(http://evil.example/x)}</style></svg>",
    ],
    ["a style with an expression", '<svg><rect style="width:expression(alert(1))"/></svg>'],
    ["a style with a javascript url", '<svg><rect style="fill:url(javascript:alert(1))"/></svg>'],
    [
      "a style with an escaped javascript",
      '<svg><rect style="fill:\\75rl(javascript:alert(1))"/></svg>',
    ],
    ["a fill that is an external url", '<svg><rect fill="url(http://evil.example/x#a)"/></svg>'],
    [
      "an HTML element inside",
      '<svg><iframe src="https://evil.example"/><body onload="alert(1)"/></svg>',
    ],
    ["an embed", '<svg><embed src="x.swf"/><object data="x"/></svg>'],
    ["a handler with entity encoding", '<svg><rect onclick="&#97;lert(1)"/></svg>'],
  ];
  for (const [name, input] of attacks) {
    it(`removes ${name}`, () => {
      const out = clean(input);
      expect(out).not.toMatch(
        /<script|<iframe|<foreignObject|<animate|<set\b|<image|<embed|<object|<body|<a[ >]/i,
      );
      expect(out).not.toMatch(/\son[a-z]+=/i);
      expect(out).not.toMatch(
        /javascript:|vbscript:|data:|expression\(|@import|evil\.example|alert\(/i,
      );
      expect(out.startsWith("<svg")).toBe(true);
    });
  }

  it("keeps a safe style block but drops one that could load something", () => {
    expect(
      clean('<svg><style>.a{fill:#36c;stroke:url(#g)}</style><rect class="a"/></svg>'),
    ).toContain(".a{fill:#36c");
    expect(clean("<svg><style>@font-face{src:url(http://x/y)}</style><rect/></svg>")).not.toContain(
      "<style",
    );
  });

  const rejected: [string, string][] = [
    [
      "a DOCTYPE with an entity",
      '<!DOCTYPE svg [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><svg>&xxe;</svg>',
    ],
    [
      "a plain DOCTYPE",
      '<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd"><svg/>',
    ],
    ["another processing instruction", '<?xml-stylesheet href="x.css"?><svg/>'],
    ["a file that is not an SVG", "<html><body>hi</body></html>"],
    ["text that is not a drawing", "hello"],
    ["an empty file", ""],
    ["an element left open", "<svg><g><rect/></svg>"],
    ["too many elements", `<svg>${"<g/>".repeat(20_001)}</svg>`],
    ["elements nested too deeply", `<svg>${"<g>".repeat(70)}${"</g>".repeat(70)}</svg>`],
  ];
  for (const [name, input] of rejected) {
    it(`refuses ${name}`, () => {
      expect(() => sanitizeSvg(input)).toThrowError(/could not be accepted/);
    });
  }

  it("understands self-closing shapes and the XML declaration", () => {
    const out = clean(
      '<?xml version="1.0"?><svg width="10px" height="20"><rect width="1" height="1"/><g/></svg>',
    );
    expect(out).toContain("<rect");
    expect(sanitizeSvg('<svg width="10px" height="20"/>')).toMatchObject({ width: 10, height: 20 });
  });
});
