import { z } from "zod";

// FR-CNT-09: rich text is stored as structured JSON (the editor's own document format), never as
// HTML. `sanitizeRichText` rebuilds a document from an allowlist, so nothing the editor, a paste or
// a hand-made request carries beyond these nodes and marks survives. The web app renders it with
// React elements only.

export type RichMark = { type: "bold" | "italic" } | { type: "link"; attrs: { href: string } };
export type RichInline = { type: "text"; text: string; marks?: RichMark[] } | { type: "hardBreak" };
export type RichBlock =
  | { type: "paragraph"; content?: RichInline[] }
  | { type: "heading"; attrs: { level: 2 | 3 }; content?: RichInline[] }
  | { type: "blockquote"; content: RichBlock[] }
  | { type: "bulletList" | "orderedList"; content: RichListItem[] }
  | { type: "image"; attrs: { mediaId: string } };
export interface RichListItem {
  type: "listItem";
  content: RichBlock[];
}
export interface RichDoc {
  type: "doc";
  content: RichBlock[];
}

export const EMPTY_RICH_DOC: RichDoc = { type: "doc", content: [] };

/** Limits that keep a document from being used to exhaust the server or the page. */
export const RICH_TEXT_LIMITS = {
  maxDepth: 6,
  maxNodes: 3000,
  maxLinkLength: 2000,
  /** Size of the incoming JSON, in characters. */
  maxInputLength: 400_000,
} as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const HTTPS_ADDRESS = /^https:\/\/(?:[\p{L}\p{N}-]+\.)+\p{L}{2,}(?::\d{1,5})?(?:[/?#][^\s]*)?$/u;

/** A link may go to a secure web address, an e-mail address, or a page on this site. */
export function safeHref(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const href = value.trim();
  if (href.length === 0 || href.length > RICH_TEXT_LIMITS.maxLinkLength) return null;
  // eslint-disable-next-line no-control-regex -- refuses hidden control characters in an address
  if (/[\u0000-\u001f\u007f\s]/.test(href)) return null;
  if (href.startsWith("/")) return href.startsWith("//") || href.includes("\\") ? null : href;
  if (href.startsWith("#")) return /^#[\w-]{1,100}$/.test(href) ? href : null;
  if (HTTPS_ADDRESS.test(href)) return href;
  if (/^mailto:[^\s@]+@[^\s@]+$/.test(href)) return href;
  return null;
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

class Budget {
  nodes = 0;
  take(): boolean {
    this.nodes += 1;
    return this.nodes <= RICH_TEXT_LIMITS.maxNodes;
  }
}

function cleanMarks(raw: unknown): RichMark[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const marks: RichMark[] = [];
  const seen = new Set<string>();
  for (const mark of raw.slice(0, 6)) {
    if (!isObject(mark) || typeof mark["type"] !== "string" || seen.has(mark["type"])) continue;
    if (mark["type"] === "bold" || mark["type"] === "italic") {
      seen.add(mark["type"]);
      marks.push({ type: mark["type"] });
    } else if (mark["type"] === "link") {
      const attrs = isObject(mark["attrs"]) ? mark["attrs"] : {};
      const href = safeHref(attrs["href"]);
      if (href) {
        seen.add("link");
        marks.push({ type: "link", attrs: { href } });
      }
    }
  }
  return marks.length ? marks : undefined;
}

function cleanInline(raw: unknown, budget: Budget): RichInline[] {
  if (!Array.isArray(raw)) return [];
  const out: RichInline[] = [];
  for (const node of raw) {
    if (!isObject(node) || !budget.take()) continue;
    if (node["type"] === "text" && typeof node["text"] === "string" && node["text"] !== "") {
      const marks = cleanMarks(node["marks"]);
      out.push(
        marks ? { type: "text", text: node["text"], marks } : { type: "text", text: node["text"] },
      );
    } else if (node["type"] === "hardBreak") {
      out.push({ type: "hardBreak" });
    }
  }
  return out;
}

function cleanBlocks(raw: unknown, depth: number, budget: Budget): RichBlock[] {
  if (!Array.isArray(raw) || depth > RICH_TEXT_LIMITS.maxDepth) return [];
  const out: RichBlock[] = [];
  for (const node of raw) {
    if (!isObject(node) || !budget.take()) continue;
    switch (node["type"]) {
      case "paragraph": {
        const content = cleanInline(node["content"], budget);
        out.push(content.length ? { type: "paragraph", content } : { type: "paragraph" });
        break;
      }
      case "heading": {
        const attrs = isObject(node["attrs"]) ? node["attrs"] : {};
        const level = attrs["level"] === 3 ? 3 : 2;
        const content = cleanInline(node["content"], budget);
        out.push(
          content.length
            ? { type: "heading", attrs: { level }, content }
            : { type: "heading", attrs: { level } },
        );
        break;
      }
      case "blockquote": {
        const content = cleanBlocks(node["content"], depth + 1, budget).filter(
          (b) => b.type === "paragraph",
        );
        if (content.length) out.push({ type: "blockquote", content });
        break;
      }
      case "bulletList":
      case "orderedList": {
        const items: RichListItem[] = [];
        for (const item of Array.isArray(node["content"]) ? node["content"] : []) {
          if (!isObject(item) || item["type"] !== "listItem" || !budget.take()) continue;
          const content = cleanBlocks(item["content"], depth + 1, budget).filter(
            (b) => b.type === "paragraph" || b.type === "bulletList" || b.type === "orderedList",
          );
          if (content.length) items.push({ type: "listItem", content });
        }
        if (items.length) out.push({ type: node["type"], content: items });
        break;
      }
      case "image": {
        const attrs = isObject(node["attrs"]) ? node["attrs"] : {};
        const id = attrs["mediaId"];
        if (typeof id === "string" && UUID.test(id)) {
          out.push({ type: "image", attrs: { mediaId: id.toLowerCase() } });
        }
        break;
      }
      default:
        break; // anything else (scripts, embeds, tables, unknown nodes) is dropped
    }
  }
  return out;
}

/** Rebuilds a document from the allowlist. Never throws; anything unusable becomes an empty document. */
export function sanitizeRichText(input: unknown): RichDoc {
  if (!isObject(input) || input["type"] !== "doc") return { type: "doc", content: [] };
  return { type: "doc", content: cleanBlocks(input["content"], 1, new Budget()) };
}

function inlineText(nodes: RichInline[] | undefined): number {
  return (nodes ?? []).reduce((sum, n) => sum + (n.type === "text" ? [...n.text].length : 1), 0);
}
function blockText(block: RichBlock): number {
  switch (block.type) {
    case "paragraph":
    case "heading":
      return inlineText(block.content);
    case "blockquote":
      return block.content.reduce((s, b) => s + blockText(b), 0);
    case "bulletList":
    case "orderedList":
      return block.content.reduce(
        (s, item) => s + item.content.reduce((t, b) => t + blockText(b), 0),
        0,
      );
    case "image":
      return 0;
  }
}

/** Characters of readable text (what the limits in the SRS count). */
export function richTextLength(doc: RichDoc): number {
  return doc.content.reduce((sum, block) => sum + blockText(block), 0);
}

/** A document with no text and no picture. */
export function isRichTextEmpty(doc: RichDoc): boolean {
  const hasImage = (b: RichBlock): boolean =>
    b.type === "image" ||
    (b.type === "blockquote" && b.content.some(hasImage)) ||
    ((b.type === "bulletList" || b.type === "orderedList") &&
      b.content.some((i) => i.content.some(hasImage)));
  return richTextLength(doc) === 0 && !doc.content.some(hasImage);
}

/** Every image a document uses, for the publish check and "where used". */
export function richTextMediaIds(doc: RichDoc): string[] {
  const ids: string[] = [];
  const walk = (b: RichBlock) => {
    if (b.type === "image") ids.push(b.attrs.mediaId);
    else if (b.type === "blockquote") b.content.forEach(walk);
    else if (b.type === "bulletList" || b.type === "orderedList") {
      b.content.forEach((i) => i.content.forEach(walk));
    }
  };
  doc.content.forEach(walk);
  return ids;
}

/**
 * The field type for rich text: accepts anything, returns the rebuilt document. A request too large
 * to be sensible is refused rather than rebuilt.
 */
function jsonSize(value: unknown): number {
  try {
    return JSON.stringify(value)?.length ?? 0;
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

export const richTextSchema = z
  .unknown()
  .superRefine((value, ctx) => {
    if (value === undefined || value === null) return;
    if (jsonSize(value) > RICH_TEXT_LIMITS.maxInputLength)
      ctx.addIssue({ code: "custom", message: "too_long" });
  })
  .transform((value) => sanitizeRichText(value));
