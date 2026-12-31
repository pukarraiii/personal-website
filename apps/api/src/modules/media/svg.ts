import { Parser } from "htmlparser2";
import { MEDIA_POLICY } from "../../config/media.js";
import { AppError } from "../../lib/errors.js";

// FR-MED-03: an SVG is accepted only after active content is removed. This is a rebuild from an
// allowlist, not a search for bad things: the file is parsed, and a new document is written out
// containing only the elements and attributes listed here, with their values checked. Anything not
// listed (scripts, foreignObject, event handlers, links, external images) never reaches the output.
// A file that cannot be parsed strictly, or that uses a DOCTYPE or other declarations, is rejected.

const SVG_NAMESPACE = "http://www.w3.org/2000/svg";

const ELEMENTS = new Set([
  "svg",
  "g",
  "defs",
  "title",
  "desc",
  "path",
  "rect",
  "circle",
  "ellipse",
  "line",
  "polyline",
  "polygon",
  "text",
  "tspan",
  "linearGradient",
  "radialGradient",
  "stop",
  "clipPath",
  "mask",
  "pattern",
  "use",
  "symbol",
  "marker",
  "style",
  "filter",
  "feGaussianBlur",
  "feOffset",
  "feColorMatrix",
  "feBlend",
  "feComposite",
  "feFlood",
  "feMerge",
  "feMergeNode",
  "feDropShadow",
]);

/** Elements whose text content is kept (everything else keeps no text). */
const TEXT_ELEMENTS = new Set(["text", "tspan", "title", "desc"]);

const ATTRIBUTES = new Set([
  "id",
  "class",
  "style",
  "transform",
  "fill",
  "stroke",
  "stroke-width",
  "stroke-linecap",
  "stroke-linejoin",
  "stroke-dasharray",
  "stroke-dashoffset",
  "stroke-miterlimit",
  "stroke-opacity",
  "fill-opacity",
  "fill-rule",
  "clip-rule",
  "opacity",
  "d",
  "points",
  "x",
  "y",
  "cx",
  "cy",
  "r",
  "rx",
  "ry",
  "x1",
  "y1",
  "x2",
  "y2",
  "width",
  "height",
  "viewBox",
  "preserveAspectRatio",
  "version",
  "offset",
  "stop-color",
  "stop-opacity",
  "gradientUnits",
  "gradientTransform",
  "spreadMethod",
  "fx",
  "fy",
  "patternUnits",
  "patternTransform",
  "patternContentUnits",
  "clip-path",
  "mask",
  "filter",
  "marker-start",
  "marker-mid",
  "marker-end",
  "markerWidth",
  "markerHeight",
  "refX",
  "refY",
  "orient",
  "markerUnits",
  "font-family",
  "font-size",
  "font-weight",
  "font-style",
  "text-anchor",
  "dx",
  "dy",
  "letter-spacing",
  "role",
  "aria-label",
  "aria-hidden",
  "aria-labelledby",
  "aria-describedby",
  "focusable",
  "lang",
  "xml:space",
  "clipPathUnits",
  "maskUnits",
  "maskContentUnits",
  "in",
  "in2",
  "result",
  "stdDeviation",
  "values",
  "type",
  "mode",
  "operator",
  "k1",
  "k2",
  "k3",
  "k4",
  "flood-color",
  "flood-opacity",
  "color-interpolation-filters",
  "filterUnits",
  "primitiveUnits",
  "visibility",
  "display",
  "vector-effect",
  "paint-order",
  "color",
  "text-decoration",
  "dominant-baseline",
  "baseline-shift",
  "shape-rendering",
  "text-rendering",
]);

/** Where a link (to a shape in the same file) is allowed. */
const HREF_ELEMENTS = new Set(["use", "linearGradient", "radialGradient", "pattern", "filter"]);
const LOCAL_REFERENCE = /^#[A-Za-z_][\w.:-]*$/;

function reject(reason: string): never {
  throw new AppError(
    422,
    "svg_rejected",
    `That SVG could not be accepted (${reason}). Export it again from your drawing program as plain SVG.`,
  );
}

/** A value may refer to a shape in the same file with url(#name), but never to anything else. */
function valueIsSafe(value: string): boolean {
  if (/javascript:|vbscript:|data:|expression\s*\(|<|&#|\\/i.test(value)) return false;
  for (const match of value.matchAll(/url\(\s*([^)]*)\)/gi)) {
    const target = (match[1] ?? "").trim().replace(/^["']|["']$/g, "");
    if (!LOCAL_REFERENCE.test(target)) return false;
  }
  return true;
}

/** Style rules are kept only if they cannot load anything or run anything. */
function cssIsSafe(css: string): boolean {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  if (text.includes("/*") || text.includes("*/")) return false;
  if (/[\\<]|@|expression|javascript|vbscript|behavior|binding|image-set|src\s*:/i.test(text)) {
    return false;
  }
  return valueIsSafe(text);
}

const escapeText = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escapeAttribute = (value: string) =>
  [...escapeText(value).replace(/"/g, "&quot;")]
    .filter((ch) => ch.charCodeAt(0) > 0x1f && ch.charCodeAt(0) !== 0x7f)
    .join("");

export interface CleanSvg {
  svg: string;
  width: number | null;
  height: number | null;
}

function dimensionsOf(attributes: Record<string, string>) {
  const box = (attributes["viewBox"] ?? "")
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (box.length === 4 && box.every(Number.isFinite) && box[2]! > 0 && box[3]! > 0) {
    return { width: Math.round(box[2]!), height: Math.round(box[3]!) };
  }
  const size = (value: string | undefined) => {
    const parsed = parseFloat(value ?? "");
    return Number.isFinite(parsed) && parsed > 0 && /^[\d.]+(px)?$/.test((value ?? "").trim())
      ? Math.round(parsed)
      : null;
  };
  return { width: size(attributes["width"]), height: size(attributes["height"]) };
}

export function sanitizeSvg(source: string): CleanSvg {
  const out: string[] = [];
  const open: string[] = [];
  let skipping = 0; // depth inside an element that is being dropped
  let seenRoot = false;
  let elements = 0;
  let depth = 0;
  let rootAttributes: Record<string, string> = {};
  let css = "";
  let styleStart = 0;
  /** The element just opened and not yet followed by anything: closing it at once is a self-closing tag. */
  let justOpened: string | null = null;

  const parser = new Parser(
    {
      onopentag(name, attributes) {
        justOpened = name;
        elements += 1;
        depth += 1;
        if (elements > MEDIA_POLICY.svgMaxElements) reject("too many elements");
        if (depth > MEDIA_POLICY.svgMaxDepth) reject("nested too deeply");
        if (skipping > 0) {
          skipping += 1;
          return;
        }
        if (!seenRoot) {
          if (name !== "svg") reject("the file is not an SVG drawing");
          seenRoot = true;
        }
        if (!ELEMENTS.has(name)) {
          skipping = 1; // dropped with everything inside it
          return;
        }
        const kept: string[] = [];
        const keptValues: Record<string, string> = {};
        for (const [rawName, value] of Object.entries(attributes)) {
          const attr = rawName === "xlink:href" ? "href" : rawName;
          if (attr === "href") {
            if (!HREF_ELEMENTS.has(name) || !LOCAL_REFERENCE.test(value.trim())) continue;
          } else if (!ATTRIBUTES.has(attr)) {
            continue;
          }
          if (attr === "style" ? !cssIsSafe(value) : !valueIsSafe(value)) continue;
          kept.push(` ${attr}="${escapeAttribute(value)}"`);
          keptValues[attr] = value;
        }
        if (name === "svg" && open.length === 0) {
          rootAttributes = keptValues;
          kept.unshift(` xmlns="${SVG_NAMESPACE}"`);
        }
        if (name === "style") {
          css = "";
          styleStart = out.length;
        }
        open.push(name);
        out.push(`<${name}${kept.join("")}>`);
      },
      ontext(data) {
        justOpened = null;
        if (skipping > 0) return;
        const current = open[open.length - 1];
        if (current === "style") css += data;
        else if (current && TEXT_ELEMENTS.has(current)) out.push(escapeText(data));
      },
      onclosetag(name, implied) {
        depth -= 1;
        // htmlparser2 reports a self-closing tag as an implied close of the element just opened.
        // Any other implied close means a tag was left open or closed out of order.
        const selfClosed = justOpened === name;
        justOpened = null;
        if (implied && !selfClosed) reject("it is not well formed");
        if (skipping > 0) {
          skipping -= 1;
          return;
        }
        open.pop();
        if (name === "style") {
          // Keep a style block only if every rule in it is safe; otherwise drop it whole.
          if (!cssIsSafe(css)) {
            out.length = styleStart;
            return;
          }
          out.push(escapeText(css));
        }
        out.push(`</${name}>`);
      },
      onprocessinginstruction(name) {
        // The XML declaration is dropped; a DOCTYPE or any other declaration can define entities.
        if (name.toLowerCase() !== "?xml") reject("it uses a declaration that is not accepted");
      },
      onerror() {
        reject("it could not be read");
      },
    },
    {
      xmlMode: true,
      decodeEntities: true,
      recognizeSelfClosing: true,
      lowerCaseTags: false,
      lowerCaseAttributeNames: false,
    },
  );

  parser.write(source);
  parser.end();
  if (!seenRoot || open.length > 0) reject("it is not well formed");

  const { width, height } = dimensionsOf(rootAttributes);
  return { svg: out.join(""), width, height };
}
