import { describe, expect, it } from "vitest";
import {
  ACCEPTED_MEDIA_TYPES,
  findMediaRefs,
  listMediaQuerySchema,
  mediaDetailsSchema,
  updateMediaSchema,
  uploadDetailsSchema,
} from "./index.js";

const ID = "3f2c1b9a-7d4e-4a8b-9c1d-2e3f4a5b6c7d";

describe("accepted types", () => {
  it("are the seven the SRS lists, each with a kind", () => {
    expect(Object.keys(ACCEPTED_MEDIA_TYPES).sort()).toEqual([
      "application/pdf",
      "image/avif",
      "image/gif",
      "image/jpeg",
      "image/png",
      "image/svg+xml",
      "image/webp",
    ]);
    expect(ACCEPTED_MEDIA_TYPES["image/svg+xml"]).toBe("VECTOR");
    expect(ACCEPTED_MEDIA_TYPES["application/pdf"]).toBe("DOCUMENT");
  });
});

describe("details", () => {
  it("limits the title to 100 characters and treats blank as not set", () => {
    expect(uploadDetailsSchema.parse({ title: "  " })).toEqual({ title: null });
    expect(uploadDetailsSchema.safeParse({ title: "x".repeat(100) }).success).toBe(true);
    expect(uploadDetailsSchema.safeParse({ title: "x".repeat(101) }).success).toBe(false);
  });
  it("reads form fields sent as text", () => {
    expect(uploadDetailsSchema.parse({ decorative: "true", altText: " A cat " })).toEqual({
      decorative: true,
      altText: "A cat",
    });
    expect(mediaDetailsSchema.safeParse({ decorative: "maybe" }).success).toBe(false);
  });
  it("refuses unknown fields, and an empty update", () => {
    expect(uploadDetailsSchema.safeParse({ kind: "IMAGE" }).success).toBe(false);
    expect(updateMediaSchema.safeParse({}).success).toBe(false);
    expect(updateMediaSchema.safeParse({ caption: "Hello" }).success).toBe(true);
  });
  it("bounds the list query", () => {
    expect(listMediaQuerySchema.parse({}).limit).toBe(24);
    expect(listMediaQuerySchema.safeParse({ limit: 500 }).success).toBe(false);
    expect(listMediaQuerySchema.safeParse({ kind: "AUDIO" }).success).toBe(false);
  });
});

describe("findMediaRefs", () => {
  it("finds references anywhere in saved content, with where they are", () => {
    const content = {
      hero: { mediaId: ID },
      gallery: [{ mediaId: ID.replace("3f2c", "AAAA") }, { caption: "x" }],
      nested: { deep: { deeper: { mediaId: "not-a-uuid" } } },
    };
    expect(findMediaRefs(content)).toEqual([
      { id: ID, path: "hero.mediaId" },
      { id: ID.replace("3f2c", "aaaa"), path: "gallery[0].mediaId" },
    ]);
  });
  it("copes with odd input and cannot be sent into a loop of depth", () => {
    expect(findMediaRefs(null)).toEqual([]);
    expect(findMediaRefs("text")).toEqual([]);
    let deep: Record<string, unknown> = { mediaId: ID };
    for (let i = 0; i < 40; i += 1) deep = { child: deep };
    expect(findMediaRefs(deep)).toEqual([]);
  });
});
