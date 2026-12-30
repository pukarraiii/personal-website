import { describe, expect, it } from "vitest";
import {
  CONTENT_TYPES,
  contentTypeFromParam,
  contentTypeToParam,
  createContentSchema,
  isReservedSlug,
  proposeSlug,
  publicPath,
  slugSchema,
  updateContentSchema,
} from "./index.js";

describe("public paths", () => {
  it("gives services, projects and pages an address, and the rest none", () => {
    expect(publicPath("SERVICE", "web-design")).toBe("/services/web-design");
    expect(publicPath("PROJECT", "rebrand")).toBe("/portfolio/rebrand");
    expect(publicPath("PAGE", "faq")).toBe("/faq");
    expect(publicPath("TESTIMONIAL", "x")).toBeNull();
    expect(publicPath("HOME_SECTION", "x")).toBeNull();
    expect(publicPath("PROFILE_ENTRY", "x")).toBeNull();
  });
  it("round-trips every type through its URL form", () => {
    for (const type of CONTENT_TYPES) {
      expect(contentTypeFromParam(contentTypeToParam(type))).toBe(type);
    }
    expect(contentTypeFromParam("nonsense")).toBeNull();
    expect(contentTypeToParam("PROFILE_ENTRY")).toBe("profile-entry");
  });
});

describe("slugs", () => {
  it("proposes a lower-case hyphenated slug from a title", () => {
    expect(proposeSlug("  Brand Identity & Logo Design!  ")).toBe("brand-identity-logo-design");
    expect(proposeSlug("Café 2026")).toBe("café-2026");
  });
  it("keeps letters of other scripts (Nepali) and falls back for nothing usable", () => {
    expect(proposeSlug("मेरो परियोजना")).toBe("मेरो-परियोजना");
    expect(proposeSlug("!!!")).toBe("item");
    expect(proposeSlug("a".repeat(200)).length).toBeLessThanOrEqual(80);
  });
  it("accepts only clean slugs", () => {
    for (const ok of ["a", "web-design", "2026-plan", "मेरो-परियोजना"]) {
      expect(slugSchema.safeParse(ok).success).toBe(true);
    }
    for (const bad of ["", "-a", "a-", "a--b", "a b", "a/b", "a.b", "A_B", "a".repeat(81)]) {
      expect(slugSchema.safeParse(bad).success).toBe(false);
    }
  });
  it("reserves route names for custom pages only", () => {
    expect(isReservedSlug("PAGE", "admin")).toBe(true);
    expect(isReservedSlug("PAGE", "faq")).toBe(false);
    expect(isReservedSlug("SERVICE", "admin")).toBe(false);
  });
});

describe("content input schemas", () => {
  it("requires a type and title, and rejects unknown fields", () => {
    expect(createContentSchema.safeParse({ type: "SERVICE", title: "Design" }).success).toBe(true);
    expect(createContentSchema.safeParse({ type: "NOPE", title: "x" }).success).toBe(false);
    expect(createContentSchema.safeParse({ type: "SERVICE", title: "  " }).success).toBe(false);
    expect(
      createContentSchema.safeParse({ type: "SERVICE", title: "x", state: "PUBLISHED" }).success,
    ).toBe(false);
  });
  it("needs a revision and at least one change to update", () => {
    expect(updateContentSchema.safeParse({ revision: 1, title: "New" }).success).toBe(true);
    expect(updateContentSchema.safeParse({ revision: 1 }).success).toBe(false);
    expect(updateContentSchema.safeParse({ title: "New" }).success).toBe(false);
    expect(updateContentSchema.safeParse({ revision: 0, title: "New" }).success).toBe(false);
    expect(updateContentSchema.parse({ revision: 2, title: "x" }).source).toBe("save");
  });
});
