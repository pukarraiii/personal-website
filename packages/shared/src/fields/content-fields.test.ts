import { describe, expect, it } from "vitest";
import { CONTENT_TYPES } from "../enums.js";
import {
  draftFieldsSchemaFor,
  homeFieldsSchema,
  profileFieldsSchema,
  projectFieldsSchema,
  serviceFieldsSchema,
  siteToday,
  testimonialFieldsSchema,
  typeProblems,
} from "./content-fields.js";

const NOW = new Date("2026-12-30T10:00:00Z");
const ID = "11111111-2222-4333-8444-555555555555";
const doc = (t: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: t }] }],
});

describe("every type has a strict schema", () => {
  it("covers each content type and refuses unknown fields (no ratings, no stray data)", () => {
    for (const type of CONTENT_TYPES) {
      const schema = draftFieldsSchemaFor(type);
      expect(
        schema.safeParse({ rating: 5, stars: 5, averageRating: 4.8, html: "<b>x</b>" }).success,
        type,
      ).toBe(false);
    }
    expect(testimonialFieldsSchema.safeParse({ quotation: "Great", rating: 5 }).success).toBe(
      false,
    );
  });
  it("accepts an empty draft for the types that have no fixed kind", () => {
    for (const type of ["SERVICE", "PROJECT", "TESTIMONIAL", "PAGE"] as const) {
      expect(draftFieldsSchemaFor(type).safeParse({}).success, type).toBe(true);
    }
    expect(profileFieldsSchema.safeParse({}).success).toBe(false);
    expect(profileFieldsSchema.safeParse({ kind: "SKILL" }).success).toBe(true);
  });
  it("uses the Home page rules for the locked page", () => {
    expect(draftFieldsSchemaFor("PAGE", { home: true })).toBe(homeFieldsSchema);
  });
});

describe("limits from the SRS tables", () => {
  const bad = (schema: { safeParse: (v: unknown) => { success: boolean } }, value: unknown) =>
    schema.safeParse(value).success;
  it("services", () => {
    expect(bad(serviceFieldsSchema, { shortDescription: "x".repeat(161) })).toBe(false);
    expect(bad(serviceFieldsSchema, { shortDescription: "x".repeat(160) })).toBe(true);
    expect(bad(serviceFieldsSchema, { price: { amount: 0, currency: "NPR" } })).toBe(false);
    expect(bad(serviceFieldsSchema, { price: { amount: -5, currency: "NPR" } })).toBe(false);
    expect(bad(serviceFieldsSchema, { price: { amount: 5000, currency: "npr" } })).toBe(true);
    expect(bad(serviceFieldsSchema, { price: { amount: 5000, currency: "RUPEES" } })).toBe(false);
    expect(bad(serviceFieldsSchema, { audience: ["SME", "GIANT"] })).toBe(false);
  });
  it("projects", () => {
    expect(bad(projectFieldsSchema, { summary: "x".repeat(201) })).toBe(false);
    expect(
      bad(projectFieldsSchema, { gallery: Array.from({ length: 21 }, () => ({ mediaId: ID })) }),
    ).toBe(false);
    expect(
      bad(projectFieldsSchema, { gallery: Array.from({ length: 20 }, () => ({ mediaId: ID })) }),
    ).toBe(true);
    expect(
      bad(projectFieldsSchema, {
        tagIds: Array.from(
          { length: 16 },
          (_, i) => `11111111-2222-4333-8444-5555555555${String(i).padStart(2, "0")}`,
        ),
      }),
    ).toBe(false);
    expect(bad(projectFieldsSchema, { videoUrl: "http://example.com/v" })).toBe(false);
    expect(bad(projectFieldsSchema, { videoUrl: "https://example.com/v" })).toBe(true);
    expect(
      bad(projectFieldsSchema, { externalLinks: [{ label: "Live", url: "javascript:alert(1)" }] }),
    ).toBe(false);
    expect(bad(projectFieldsSchema, { cover: { mediaId: ID, focalX: 1.5 } })).toBe(false);
    expect(projectFieldsSchema.parse({ cover: { mediaId: ID } }).cover).toEqual({
      mediaId: ID,
      focalX: 0.5,
      focalY: 0.5,
    });
  });
  it("testimonials", () => {
    expect(bad(testimonialFieldsSchema, { quotation: "x".repeat(501) })).toBe(false);
    expect(bad(testimonialFieldsSchema, { permissionDate: "30/12/2026" })).toBe(false);
    expect(bad(testimonialFieldsSchema, { permissionDate: "2026-12-30" })).toBe(true);
  });
  it("profile", () => {
    expect(bad(profileFieldsSchema, { kind: "ABOUT", tagline: "x".repeat(121) })).toBe(false);
    expect(bad(profileFieldsSchema, { kind: "SKILL", level: "EXPERT" })).toBe(false);
    expect(bad(profileFieldsSchema, { kind: "SKILL", level: 80 })).toBe(false);
    expect(bad(profileFieldsSchema, { kind: "SKILL", level: "PROFICIENT" })).toBe(true);
    expect(bad(profileFieldsSchema, { kind: "CERTIFICATION", link: "not a link" })).toBe(false);
    expect(bad(profileFieldsSchema, { kind: "EXPERIENCE", dateOfBirth: "1990-01-01" })).toBe(false);
  });
  it("home page keeps featured lists to the chosen limits (FR-HOM-05)", () => {
    const ids = (n: number) =>
      Array.from({ length: n }, (_, i) => `11111111-2222-4333-8444-5555555555${10 + i}`);
    expect(bad(homeFieldsSchema, { featuredServiceIds: ids(3) })).toBe(true);
    expect(bad(homeFieldsSchema, { featuredServiceIds: ids(4) })).toBe(false);
    expect(bad(homeFieldsSchema, { featuredProjectIds: ids(6) })).toBe(true);
    expect(bad(homeFieldsSchema, { featuredProjectIds: ids(7) })).toBe(false);
    expect(bad(homeFieldsSchema, { featuredTestimonialIds: ids(7) })).toBe(false);
  });
  it("home page", () => {
    expect(bad(homeFieldsSchema, { hero: { headline: "x".repeat(81) } })).toBe(false);
    expect(bad(homeFieldsSchema, { hero: { statement: "x".repeat(221) } })).toBe(false);
    expect(
      bad(homeFieldsSchema, { hero: { primary: { label: "x".repeat(31), target: "/contact" } } }),
    ).toBe(false);
    expect(
      bad(homeFieldsSchema, {
        hero: { primary: { label: "Enquire", target: "http://example.com" } },
      }),
    ).toBe(false);
    expect(
      bad(homeFieldsSchema, {
        sections: [
          { section: "SERVICES", visible: true },
          { section: "SERVICES", visible: false },
        ],
      }),
    ).toBe(false);
  });
});

describe("what must be true before publishing", () => {
  const problems = (type: Parameters<typeof typeProblems>[0], content: unknown, home = false) =>
    typeProblems(type, content, { home, now: NOW });

  it("a service needs a short description and a full description", () => {
    expect(Object.keys(problems("SERVICE", {}))).toEqual([
      "content.shortDescription",
      "content.description",
    ]);
    expect(problems("SERVICE", { shortDescription: "s", description: doc("d") })).toEqual({});
    expect(
      problems("SERVICE", {
        shortDescription: "s",
        description: doc("d"),
        secondPrice: { amount: 1, currency: "USD" },
      }),
    ).toEqual({ "content.secondPrice": ["needs_price"] });
  });
  it("a project needs a summary, a role, a category and a cover (AC-PRM-1)", () => {
    expect(Object.keys(problems("PROJECT", {}))).toEqual([
      "content.summary",
      "content.role",
      "content.categoryIds",
      "content.cover",
    ]);
    expect(
      problems("PROJECT", { summary: "s", role: "r", categoryIds: [ID], cover: { mediaId: ID } }),
    ).toEqual({});
  });
  it("a testimonial needs permission and its date, not in the future (FR-TSM-03, FR-TST-04)", () => {
    const base = { quotation: "Great", attribution: "A. Client" };
    expect(problems("TESTIMONIAL", base)).toEqual({
      "content.permission": ["permission_required"],
      "content.permissionDate": ["required"],
    });
    expect(
      problems("TESTIMONIAL", { ...base, permission: true, permissionDate: "2027-01-01" }),
    ).toEqual({ "content.permissionDate": ["in_future"] });
    expect(
      problems("TESTIMONIAL", { ...base, permission: true, permissionDate: "2026-12-30" }),
    ).toEqual({});
    expect(
      problems("TESTIMONIAL", { ...base, permission: false, permissionDate: "2026-12-30" }),
    ).toEqual({ "content.permission": ["permission_required"] });
  });
  it("a photograph needs its own permission (FR-TST-07)", () => {
    const ok = { quotation: "q", attribution: "a", permission: true, permissionDate: "2026-12-01" };
    expect(problems("TESTIMONIAL", { ...ok, photo: { mediaId: ID } })).toEqual({
      "content.photo": ["photo_not_permitted"],
    });
    expect(
      problems("TESTIMONIAL", { ...ok, photo: { mediaId: ID }, photoPermitted: true }),
    ).toEqual({});
  });
  it("the site day is Nepal's, not UTC", () => {
    expect(siteToday(new Date("2026-12-30T19:00:00Z"))).toBe("2026-12-31");
    expect(siteToday(new Date("2026-12-30T10:00:00Z"))).toBe("2026-12-30");
  });
  it("an experience entry's end cannot be before its start, and 'Present' needs no end (AC-PFM-1, AC-ABT-2)", () => {
    const base = { kind: "EXPERIENCE", organisation: "Acme", start: "2020-05" };
    expect(problems("PROFILE_ENTRY", { ...base, end: "2019-01" })).toEqual({
      "content.end": ["before_start"],
    });
    expect(problems("PROFILE_ENTRY", { ...base, end: "2021-01" })).toEqual({});
    expect(problems("PROFILE_ENTRY", { ...base, current: true })).toEqual({});
    expect(problems("PROFILE_ENTRY", base)).toEqual({ "content.end": ["required"] });
  });
  it("the About entry needs a tagline, a biography within 3,000 characters and a portrait", () => {
    expect(Object.keys(problems("PROFILE_ENTRY", { kind: "ABOUT" }))).toEqual([
      "content.tagline",
      "content.biography",
      "content.portrait",
    ]);
    expect(
      problems("PROFILE_ENTRY", {
        kind: "ABOUT",
        tagline: "t",
        biography: doc("b".repeat(3001)),
        portrait: { mediaId: ID },
      }),
    ).toEqual({ "content.biography": ["too_long"] });
  });
  it("a page needs a body; the Home page needs its hero", () => {
    expect(problems("PAGE", {})).toEqual({ "content.body": ["required"] });
    expect(problems("PAGE", { body: doc("x") })).toEqual({});
    expect(Object.keys(problems("PAGE", {}, true))).toEqual([
      "content.hero.headline",
      "content.hero.statement",
      "content.hero.image",
      "content.hero.primary",
    ]);
    expect(
      problems(
        "PAGE",
        {
          hero: {
            headline: "h",
            statement: "s",
            image: { mediaId: ID },
            primary: { label: "Go", target: "/contact" },
          },
          logos: [{ name: "A", image: { mediaId: ID }, permission: true }],
        },
        true,
      ),
    ).toEqual({ "content.logos[0].permissionDate": ["required"] });
  });
});
