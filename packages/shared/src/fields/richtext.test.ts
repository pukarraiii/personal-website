import { describe, expect, it } from "vitest";
import {
  isRichTextEmpty,
  richTextLength,
  richTextMediaIds,
  richTextSchema,
  safeHref,
  sanitizeRichText,
} from "./richtext.js";

const p = (text: string, marks?: unknown[]) => ({
  type: "paragraph",
  content: [{ type: "text", text, ...(marks ? { marks } : {}) }],
});
const doc = (...content: unknown[]) => ({ type: "doc", content });
const ID = "11111111-2222-4333-8444-555555555555";

describe("safeHref", () => {
  it("accepts a secure address, an e-mail address and a page on this site", () => {
    expect(safeHref("https://example.com/a?b=1")).toBe("https://example.com/a?b=1");
    expect(safeHref("mailto:hello@example.com")).toBe("mailto:hello@example.com");
    expect(safeHref("/services/web")).toBe("/services/web");
    expect(safeHref("#contact")).toBe("#contact");
  });
  it.each([
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    " javascript:alert(1)",
    "java\tscript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:x",
    "http://example.com",
    "//evil.example/x",
    "/\\evil.example",
    "https://user:pw@evil.example/",
    "https://",
    "file:///etc/passwd",
    "mailto:",
    "",
    "   ",
    "https://example.com/a b",
    `https://example.com/${"a".repeat(2100)}`,
  ])("refuses %j", (value) => {
    expect(safeHref(value)).toBeNull();
  });
  it("refuses anything that is not text", () => {
    for (const v of [null, undefined, 5, {}, []]) expect(safeHref(v)).toBeNull();
  });
});

describe("sanitizeRichText keeps only the allowed document", () => {
  it("keeps headings, lists, quotations, marks, links and pictures", () => {
    const input = doc(
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Title" }] },
      p("Hello ", [{ type: "bold" }, { type: "italic" }]),
      p("link", [
        { type: "link", attrs: { href: "https://example.com", target: "_blank", onclick: "x()" } },
      ]),
      { type: "bulletList", content: [{ type: "listItem", content: [p("one")] }] },
      { type: "orderedList", content: [{ type: "listItem", content: [p("two")] }] },
      { type: "blockquote", content: [p("quoted")] },
      {
        type: "image",
        attrs: { mediaId: ID.toUpperCase(), src: "http://evil.example/x.png", onerror: "x()" },
      },
    );
    const out = sanitizeRichText(input);
    expect(out.content.map((b) => b.type)).toEqual([
      "heading",
      "paragraph",
      "paragraph",
      "bulletList",
      "orderedList",
      "blockquote",
      "image",
    ]);
    expect(out.content[2]).toEqual({
      type: "paragraph",
      content: [
        {
          type: "text",
          text: "link",
          marks: [{ type: "link", attrs: { href: "https://example.com" } }],
        },
      ],
    });
    expect(out.content[6]).toEqual({ type: "image", attrs: { mediaId: ID } });
    expect(richTextMediaIds(out)).toEqual([ID]);
  });

  it("is stable: cleaning a clean document changes nothing", () => {
    const once = sanitizeRichText(
      doc(p("a", [{ type: "bold" }]), {
        type: "bulletList",
        content: [{ type: "listItem", content: [p("x")] }],
      }),
    );
    expect(sanitizeRichText(once)).toEqual(once);
  });

  const attacks: [string, unknown][] = [
    [
      "a script node",
      doc({ type: "script", content: [{ type: "text", text: "alert(1)" }] }, p("ok")),
    ],
    ["an html node", doc({ type: "html", html: "<script>alert(1)</script>" })],
    ["a raw html string", doc("<script>alert(1)</script>")],
    ["a javascript link", doc(p("x", [{ type: "link", attrs: { href: "javascript:alert(1)" } }]))],
    [
      "a data link",
      doc(p("x", [{ type: "link", attrs: { href: "data:text/html;base64,PHNjcmlwdD4=" } }])),
    ],
    ["an unknown mark", doc(p("x", [{ type: "color", attrs: { color: "red" } }]))],
    [
      "an image from an address",
      doc({ type: "image", attrs: { src: "https://evil.example/pixel.png" } }),
    ],
    ["an image with a bad id", doc({ type: "image", attrs: { mediaId: "../../etc/passwd" } })],
    ["an iframe", doc({ type: "iframe", attrs: { src: "https://evil.example" } })],
    ["a table", doc({ type: "table", content: [] })],
    [
      "extra attributes on a paragraph",
      doc({
        type: "paragraph",
        attrs: { style: "x", onclick: "x()" },
        content: [{ type: "text", text: "a" }],
      }),
    ],
  ];
  for (const [name, input] of attacks) {
    it(`removes ${name}`, () => {
      const out = sanitizeRichText(input);
      const json = JSON.stringify(out);
      expect(json).not.toMatch(
        /script|javascript|data:|iframe|evil\.example|onclick|onerror|style|src|html|color|table/i,
      );
    });
  }

  it("returns an empty document for anything that is not a document", () => {
    for (const v of [
      null,
      undefined,
      "text",
      5,
      [],
      {},
      { type: "paragraph" },
      { type: "doc" },
      { type: "doc", content: "x" },
    ]) {
      expect(sanitizeRichText(v)).toEqual({ type: "doc", content: [] });
    }
  });

  it("limits nesting and size so a document cannot exhaust the server", () => {
    let nested: unknown = p("deep");
    for (let i = 0; i < 40; i += 1)
      nested = { type: "bulletList", content: [{ type: "listItem", content: [nested] }] };
    const out = JSON.stringify(sanitizeRichText(doc(nested)));
    expect(out.match(/bulletList/g)?.length ?? 0).toBeLessThanOrEqual(8);

    const many = doc(...Array.from({ length: 6000 }, () => p("x")));
    expect(sanitizeRichText(many).content.length).toBeLessThanOrEqual(3000);
  });

  it("refuses an input that is far too large", () => {
    const huge = doc(p("x".repeat(500_000)));
    expect(richTextSchema.safeParse(huge).success).toBe(false);
    expect(richTextSchema.safeParse(doc(p("fine"))).success).toBe(true);
  });
});

describe("counting", () => {
  it("counts readable characters, not markup", () => {
    const d = sanitizeRichText(
      doc(
        p("abc", [{ type: "bold" }]),
        { type: "bulletList", content: [{ type: "listItem", content: [p("de")] }] },
        { type: "image", attrs: { mediaId: ID } },
      ),
    );
    expect(richTextLength(d)).toBe(5);
    expect(isRichTextEmpty(d)).toBe(false);
    expect(isRichTextEmpty(sanitizeRichText(doc({ type: "paragraph" })))).toBe(true);
    expect(isRichTextEmpty(sanitizeRichText(doc({ type: "image", attrs: { mediaId: ID } })))).toBe(
      false,
    );
  });
  it("counts each emoji or accented letter as one character", () => {
    expect(richTextLength(sanitizeRichText(doc(p("नमस्ते 🙂"))))).toBe([..."नमस्ते 🙂"].length);
  });
});
