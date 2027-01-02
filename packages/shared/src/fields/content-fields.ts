import { z } from "zod";
import type { ContentType } from "../enums.js";
import { mediaRefSchema, PROFILE_SECTIONS } from "../settings.js";
import { isRichTextEmpty, richTextLength, richTextSchema, type RichDoc } from "./richtext.js";

// The fields of each content type, with the limits from the SRS data tables. The schemas here are
// the **draft** rules: types and limits, but a field may still be missing (a draft can be
// incomplete). `publishProblems` (below) adds the required-ness and cross-field rules that must hold
// before anything goes live (FR-CNT-10). The Owner's words are never invented here (BR-02, BR-07):
// every default is empty.

const blankToNull = (value: unknown) => {
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
};
const text = (max: number) => z.string().trim().max(max, "too_long");
const optionalText = (max: number) =>
  z.preprocess(blankToNull, z.string().trim().max(max, "too_long").nullable()).optional();
const id = z.uuid("invalid");
const idList = (max: number) =>
  z
    .array(id)
    .max(max, "too_many")
    .refine((ids) => new Set(ids).size === ids.length, "duplicate")
    .optional();
const secureUrl = z
  .string()
  .trim()
  .max(500, "too_long")
  .pipe(z.url("invalid"))
  .refine((url) => url.startsWith("https://"), "https_only");
const optionalUrl = z.preprocess(blankToNull, secureUrl.nullable()).optional();
/** A link the Owner sets (a call to action, a menu entry): a page on this site or a secure address. */
export const linkTargetSchema = z
  .string()
  .trim()
  .max(500, "too_long")
  .refine(
    (v) =>
      (v.startsWith("/") && !v.startsWith("//") && !/\s|\\/.test(v)) || /^https:\/\/\S+$/.test(v),
    "invalid",
  );
const day = z.iso.date("invalid");

// ---------- Shared ----------

/** FR-SEO-01..03: how a page appears in search results and when shared. Empty means "use the defaults". */
export const SEO_LIMITS = { title: 70, description: 160 } as const;
export const seoSchema = z
  .object({
    title: optionalText(SEO_LIMITS.title),
    description: optionalText(SEO_LIMITS.description),
    image: mediaRefSchema.nullable().optional(),
    noindex: z.boolean().optional(),
  })
  .strict();

// ---------- Services (FR-SVC-*, FR-SVM-*) ----------

export const AUDIENCES = ["SME", "INDIVIDUAL", "ORGANISATION"] as const;
export type Audience = (typeof AUDIENCES)[number];
/** Nepalese rupee first (FR-SVC-06). The second currency is whatever the Owner types; nothing is converted. */
export const DEFAULT_CURRENCY = "NPR";
const currency = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, "invalid");
const money = z
  .object({ amount: z.number().positive("invalid").max(1_000_000_000), currency })
  .strict();

export const serviceFieldsSchema = z
  .object({
    shortDescription: optionalText(160),
    description: richTextSchema.optional(),
    outcomes: z.array(text(200).min(1)).max(20, "too_many").optional(),
    deliverables: z.array(text(200).min(1)).max(20, "too_many").optional(),
    process: z
      .array(z.object({ title: text(80).min(1), detail: optionalText(300) }).strict())
      .max(12, "too_many")
      .optional(),
    faqs: z
      .array(z.object({ question: text(200).min(1), answer: text(1000).min(1) }).strict())
      .max(20, "too_many")
      .optional(),
    price: money.nullable().optional(),
    secondPrice: money.nullable().optional(),
    audience: z.array(z.enum(AUDIENCES)).max(3).optional(),
    image: mediaRefSchema.nullable().optional(),
    featured: z.boolean().optional(),
    relatedProjectIds: idList(12),
    relatedTestimonialIds: idList(12),
    seo: seoSchema.optional(),
  })
  .strict();

// ---------- Projects (FR-PRJ-*, FR-PRM-*) ----------

export const PROJECT_GALLERY_MAX = 20;
export const PROJECT_TAGS_MAX = 15;
const focal = z.number().min(0, "invalid").max(1, "invalid");
export const projectFieldsSchema = z
  .object({
    summary: optionalText(200),
    categoryIds: idList(10),
    tagIds: idList(PROJECT_TAGS_MAX),
    role: optionalText(200),
    period: optionalText(100),
    challenge: richTextSchema.optional(),
    approach: richTextSchema.optional(),
    outcome: richTextSchema.optional(),
    cover: z
      .object({
        mediaId: z.uuid("invalid"),
        focalX: focal.default(0.5),
        focalY: focal.default(0.5),
      })
      .strict()
      .nullable()
      .optional(),
    gallery: z
      .array(z.object({ mediaId: z.uuid("invalid"), caption: optionalText(200) }).strict())
      .max(PROJECT_GALLERY_MAX, "too_many")
      .optional(),
    videoUrl: optionalUrl,
    clientName: optionalText(100),
    /** FR-PRM-06: starts as no permission. The client's name is shown only when this is true. */
    clientPermission: z.boolean().optional(),
    externalLinks: z
      .array(z.object({ label: text(60).min(1), url: secureUrl }).strict())
      .max(10, "too_many")
      .optional(),
    featured: z.boolean().optional(),
    relatedServiceIds: idList(12),
    seo: seoSchema.optional(),
  })
  .strict();

// ---------- Testimonials (FR-TST-*, FR-TSM-*) ----------

export const TESTIMONIAL_QUOTE_MAX = 500;
export const testimonialFieldsSchema = z
  .object({
    quotation: optionalText(TESTIMONIAL_QUOTE_MAX),
    attribution: optionalText(100),
    roleOrganisation: optionalText(150),
    photo: mediaRefSchema.nullable().optional(),
    /** Whether the recorded permission also covers the photograph (FR-TST-07). */
    photoPermitted: z.boolean().optional(),
    /** FR-TSM-02: permission, its date, and a private note of how it was given (never shown). */
    permission: z.boolean().optional(),
    permissionDate: z.preprocess(blankToNull, day.nullable()).optional(),
    permissionNote: optionalText(500),
    permissionWithdrawnOn: z.preprocess(blankToNull, day.nullable()).optional(),
    relatedServiceId: z.preprocess(blankToNull, id.nullable()).optional(),
    relatedProjectId: z.preprocess(blankToNull, id.nullable()).optional(),
    featured: z.boolean().optional(),
  })
  .strict();

// ---------- Profile (FR-ABT-*, FR-PFM-*) ----------

export const PROFILE_KINDS = PROFILE_SECTIONS;
export type ProfileKind = (typeof PROFILE_KINDS)[number];
/** FR-ABT-03: words only, never percentages or bars. */
export const SKILL_LEVELS = ["WORKING", "PROFICIENT", "ADVANCED"] as const;
export const BIOGRAPHY_MAX = 3000;
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "invalid");
const year = z.number().int().min(1900, "invalid").max(2200, "invalid");

const about = z.object({
  kind: z.literal("ABOUT"),
  tagline: optionalText(120),
  biography: richTextSchema.optional(),
  portrait: mediaRefSchema.nullable().optional(),
});
const skill = z.object({
  kind: z.literal("SKILL"),
  category: optionalText(50),
  level: z.enum(SKILL_LEVELS).nullable().optional(),
});
const experience = z.object({
  kind: z.literal("EXPERIENCE"),
  organisation: optionalText(150),
  start: z.preprocess(blankToNull, month.nullable()).optional(),
  end: z.preprocess(blankToNull, month.nullable()).optional(),
  current: z.boolean().optional(),
  summary: optionalText(1000),
});
const education = z.object({
  kind: z.literal("EDUCATION"),
  institution: optionalText(150),
  year: year.nullable().optional(),
  link: optionalUrl,
});
const certification = z.object({
  kind: z.literal("CERTIFICATION"),
  issuer: optionalText(150),
  year: year.nullable().optional(),
  link: optionalUrl,
});
export const profileFieldsSchema = z.discriminatedUnion("kind", [
  about.strict(),
  skill.strict(),
  experience.strict(),
  education.strict(),
  certification.strict(),
]);

// ---------- Pages (FR-PGM-05, FR-PGS-04) ----------

export const pageFieldsSchema = z
  .object({ body: richTextSchema.optional(), seo: seoSchema.optional() })
  .strict();

// ---------- Home page (FR-HOM-*, FR-PGM-02..04) ----------

export const HOME_SECTIONS = [
  "HIGHLIGHTS",
  "SERVICES",
  "PROJECTS",
  "TESTIMONIALS",
  "LOGOS",
  "PROCESS",
  "CLOSING",
] as const;
export type HomeSection = (typeof HOME_SECTIONS)[number];
/** FR-HOM-05: how many featured items the Home page shows unless the Owner chooses fewer. */
/** The testimonial limit is **proposed**: the SRS names none. */
export const HOME_FEATURED_LIMITS = { services: 3, projects: 6, testimonials: 6 } as const;
const cta = z.object({ label: text(30).min(1), target: linkTargetSchema }).strict();

export const homeFieldsSchema = z
  .object({
    hero: z
      .object({
        headline: optionalText(80),
        statement: optionalText(220),
        image: mediaRefSchema.nullable().optional(),
        primary: cta.nullable().optional(),
        secondary: cta.nullable().optional(),
      })
      .strict()
      .optional(),
    /** FR-PGM-02: the order, and whether each section is shown. Each kind appears at most once. */
    sections: z
      .array(z.object({ section: z.enum(HOME_SECTIONS), visible: z.boolean() }).strict())
      .max(HOME_SECTIONS.length)
      .refine((list) => new Set(list.map((s) => s.section)).size === list.length, "duplicate")
      .optional(),
    featuredServiceIds: idList(HOME_FEATURED_LIMITS.services),
    featuredProjectIds: idList(HOME_FEATURED_LIMITS.projects),
    featuredTestimonialIds: idList(HOME_FEATURED_LIMITS.testimonials),
    /** FR-HOM-08: figures the Owner types in. Nothing here is generated or estimated. */
    highlights: z
      .array(z.object({ label: text(60).min(1), value: text(30).min(1) }).strict())
      .max(8, "too_many")
      .optional(),
    processSteps: z
      .array(z.object({ title: text(80).min(1), detail: optionalText(300) }).strict())
      .max(8, "too_many")
      .optional(),
    /** FR-PGM-04, FR-HOM-09: a logo is shown only with its permission recorded. */
    logos: z
      .array(
        z
          .object({
            name: text(100).min(1),
            image: mediaRefSchema,
            permission: z.boolean(),
            permissionDate: z.preprocess(blankToNull, day.nullable()).optional(),
          })
          .strict(),
      )
      .max(24, "too_many")
      .optional(),
    closing: z
      .object({ headline: optionalText(120), cta: cta.nullable().optional() })
      .strict()
      .optional(),
    seo: seoSchema.optional(),
  })
  .strict();

// ---------- Choosing by type ----------

const emptyFields = z.object({}).strict();

/** Which rules a piece of content follows. The Home page is the locked page with the slug `home`. */
export function draftFieldsSchemaFor(type: ContentType, opts: { home?: boolean } = {}) {
  switch (type) {
    case "SERVICE":
      return serviceFieldsSchema;
    case "PROJECT":
      return projectFieldsSchema;
    case "TESTIMONIAL":
      return testimonialFieldsSchema;
    case "PROFILE_ENTRY":
      return profileFieldsSchema;
    case "PAGE":
      return opts.home ? homeFieldsSchema : pageFieldsSchema;
    case "HOME_SECTION":
      return emptyFields;
  }
}

/** The longest title each type allows (the SRS name/title limits). */
export const TITLE_LIMITS: Record<ContentType, number> = {
  SERVICE: 80,
  PROJECT: 100,
  TESTIMONIAL: 100,
  PROFILE_ENTRY: 150,
  PAGE: 120,
  HOME_SECTION: 120,
};

// ---------- What must be true before publishing (FR-CNT-10) ----------

export type Problems = Record<string, string[]>;
const add = (problems: Problems, field: string, code: string) => {
  (problems[field] ??= []).push(code);
};
const blank = (value: unknown) => typeof value !== "string" || value.trim() === "";
const doc = (value: unknown): RichDoc | null =>
  value && typeof value === "object" && (value as { type?: unknown }).type === "doc"
    ? (value as RichDoc)
    : null;
const empty = (value: unknown) => {
  const d = doc(value);
  return !d || isRichTextEmpty(d);
};

/** The day in Asia/Kathmandu (UTC+05:45) as YYYY-MM-DD, for "not in the future". */
export function siteToday(now: Date): string {
  return new Date(now.getTime() + (5 * 60 + 45) * 60_000).toISOString().slice(0, 10);
}

/** Required fields and cross-field rules for one type. `content` is the saved working copy. */
export function typeProblems(
  type: ContentType,
  content: unknown,
  opts: { home?: boolean; now: Date },
): Problems {
  // The saved working copy is checked field by field below; its shape is not trusted here.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const c = (content && typeof content === "object" ? content : {}) as Record<string, any>;
  const p: Problems = {};
  switch (type) {
    case "SERVICE": {
      if (blank(c["shortDescription"])) add(p, "content.shortDescription", "required");
      if (empty(c["description"])) add(p, "content.description", "required");
      if (c["secondPrice"] && !c["price"]) add(p, "content.secondPrice", "needs_price");
      break;
    }
    case "PROJECT": {
      if (blank(c["summary"])) add(p, "content.summary", "required");
      if (blank(c["role"])) add(p, "content.role", "required");
      if (!Array.isArray(c["categoryIds"]) || c["categoryIds"].length === 0) {
        add(p, "content.categoryIds", "required");
      }
      if (!c["cover"]?.mediaId) add(p, "content.cover", "required");
      break;
    }
    case "TESTIMONIAL": {
      if (blank(c["quotation"])) add(p, "content.quotation", "required");
      if (blank(c["attribution"])) add(p, "content.attribution", "required");
      // FR-TSM-03, FR-TST-04: permission and its date come first.
      if (c["permission"] !== true) add(p, "content.permission", "permission_required");
      if (blank(c["permissionDate"])) add(p, "content.permissionDate", "required");
      else if (c["permissionDate"] > siteToday(opts.now))
        add(p, "content.permissionDate", "in_future");
      if (c["photo"]?.mediaId && c["photoPermitted"] !== true)
        add(p, "content.photo", "photo_not_permitted");
      break;
    }
    case "PROFILE_ENTRY": {
      switch (c["kind"]) {
        case "ABOUT":
          if (blank(c["tagline"])) add(p, "content.tagline", "required");
          if (empty(c["biography"])) add(p, "content.biography", "required");
          else if (richTextLength(doc(c["biography"])!) > BIOGRAPHY_MAX)
            add(p, "content.biography", "too_long");
          if (!c["portrait"]?.mediaId) add(p, "content.portrait", "required");
          break;
        case "EXPERIENCE": {
          if (blank(c["organisation"])) add(p, "content.organisation", "required");
          if (blank(c["start"])) add(p, "content.start", "required");
          // AC-PFM-1: an end before the start is refused, with an explanation.
          if (c["current"] !== true && c["end"] && c["start"] && c["end"] < c["start"]) {
            add(p, "content.end", "before_start");
          }
          if (c["current"] !== true && blank(c["end"])) add(p, "content.end", "required");
          break;
        }
        case "EDUCATION":
          if (blank(c["institution"])) add(p, "content.institution", "required");
          break;
        case "CERTIFICATION":
          if (blank(c["issuer"])) add(p, "content.issuer", "required");
          break;
        default:
          break;
      }
      break;
    }
    case "PAGE": {
      if (opts.home) {
        const hero = c["hero"] ?? {};
        if (blank(hero["headline"])) add(p, "content.hero.headline", "required");
        if (blank(hero["statement"])) add(p, "content.hero.statement", "required");
        if (!hero["image"]?.mediaId) add(p, "content.hero.image", "required");
        if (!hero["primary"]) add(p, "content.hero.primary", "required");
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        for (const [i, logo] of ((c["logos"] ?? []) as any[]).entries()) {
          if (logo.permission === true && blank(logo.permissionDate)) {
            add(p, `content.logos[${i}].permissionDate`, "required");
          }
        }
      } else if (empty(c["body"])) {
        add(p, "content.body", "required");
      }
      break;
    }
    case "HOME_SECTION":
      break;
  }
  return p;
}
