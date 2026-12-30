import { describe, expect, it } from "vitest";
import {
  contactSettingSchema,
  contrastRatio,
  contrastWarnings,
  localeSettingSchema,
  PUBLIC_SETTING_KEYS,
  SETTING_DEFAULTS,
  SETTING_KEYS,
  SETTING_SCHEMAS,
  siteSettingSchema,
  themeSettingSchema,
} from "./index.js";

describe("defaults", () => {
  it("are valid under their own schemas and invent no Owner content", () => {
    for (const key of SETTING_KEYS) {
      expect(SETTING_SCHEMAS[key].safeParse(SETTING_DEFAULTS[key]).success, key).toBe(true);
    }
    expect(SETTING_DEFAULTS.theme).toMatchObject({ accent: null, background: null, text: null });
    expect(SETTING_DEFAULTS.contact).toEqual({
      email: null,
      phone: null,
      location: null,
      social: [],
    });
    expect(SETTING_DEFAULTS.locale.timeZone).toBe("Asia/Kathmandu");
    expect(SETTING_DEFAULTS.locale.maintenanceMode).toBe(false);
  });
  it("list every key as public, and only keys that exist", () => {
    for (const key of PUBLIC_SETTING_KEYS) expect(SETTING_KEYS).toContain(key);
  });
});

describe("site name", () => {
  it("needs 1 to 80 characters", () => {
    expect(siteSettingSchema.safeParse({ name: "A" }).success).toBe(true);
    expect(siteSettingSchema.safeParse({ name: "x".repeat(80) }).success).toBe(true);
    expect(siteSettingSchema.safeParse({ name: "x".repeat(81) }).success).toBe(false);
    expect(siteSettingSchema.safeParse({ name: "  " }).success).toBe(false);
    expect(siteSettingSchema.safeParse({ name: "A", extra: 1 }).success).toBe(false);
  });
});

describe("theme", () => {
  const ok = { accent: null, background: null, text: null, fontId: "inter" };
  it("takes six-digit hex colours, lower-cased, and treats blank as not set", () => {
    const parsed = themeSettingSchema.parse({ ...ok, accent: "#00D9FF", text: "  " });
    expect(parsed).toMatchObject({ accent: "#00d9ff", text: null });
  });
  it("refuses other colour formats and unknown typefaces", () => {
    for (const bad of ["red", "#fff", "#12345g", "00d9ff", "#00d9ff00", "rgb(0,0,0)"]) {
      expect(themeSettingSchema.safeParse({ ...ok, accent: bad }).success, bad).toBe(false);
    }
    expect(themeSettingSchema.safeParse({ ...ok, fontId: "comic" }).success).toBe(false);
  });
});

describe("contact", () => {
  const ok = { email: "", phone: "", location: "", social: [] };
  it("accepts blanks as not set, and trims what is given", () => {
    expect(contactSettingSchema.parse(ok)).toEqual({
      email: null,
      phone: null,
      location: null,
      social: [],
    });
    const parsed = contactSettingSchema.parse({
      email: " hello@example.com ",
      phone: "+977 1 555 0100",
      location: " Kathmandu ",
      social: [{ label: "LinkedIn", url: "https://www.linkedin.com/in/someone" }],
    });
    expect(parsed.email).toBe("hello@example.com");
    expect(parsed.location).toBe("Kathmandu");
  });
  it("refuses a bad e-mail or phone, a link that is not https, and too many links", () => {
    expect(contactSettingSchema.safeParse({ ...ok, email: "nope" }).success).toBe(false);
    expect(contactSettingSchema.safeParse({ ...ok, phone: "call me" }).success).toBe(false);
    for (const url of ["http://x.example", "javascript:alert(1)", "ftp://x.example", "x.example"]) {
      expect(
        contactSettingSchema.safeParse({ ...ok, social: [{ label: "X", url }] }).success,
        url,
      ).toBe(false);
    }
    const many = Array.from({ length: 11 }, (_, i) => ({
      label: `L${i}`,
      url: "https://x.example",
    }));
    expect(contactSettingSchema.safeParse({ ...ok, social: many }).success).toBe(false);
  });
});

describe("locale", () => {
  const ok = { timeZone: "Asia/Kathmandu", workingDays: ["MON"], maintenanceMode: false };
  it("needs a real time zone and each weekday at most once", () => {
    expect(localeSettingSchema.safeParse(ok).success).toBe(true);
    expect(localeSettingSchema.safeParse({ ...ok, timeZone: "Mars/Olympus" }).success).toBe(false);
    expect(localeSettingSchema.safeParse({ ...ok, workingDays: ["MON", "MON"] }).success).toBe(
      false,
    );
    expect(localeSettingSchema.safeParse({ ...ok, workingDays: ["FUNDAY"] }).success).toBe(false);
    expect(localeSettingSchema.safeParse({ ...ok, workingDays: [] }).success).toBe(true);
    expect(localeSettingSchema.safeParse({ ...ok, maintenanceMode: "yes" }).success).toBe(false);
  });
});

describe("contrast (FR-SET-07)", () => {
  it("matches the WCAG reference values", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 1);
    expect(contrastRatio("#ffffff", "#ffffff")).toBeCloseTo(1, 5);
    expect(contrastRatio("#777777", "#ffffff")).toBeCloseTo(4.48, 1);
    expect(contrastRatio("#767676", "#ffffff")).toBeGreaterThanOrEqual(4.5);
  });
  it("warns only for pairs where both colours are set and the ratio is below 4.5", () => {
    expect(contrastWarnings({ accent: null, background: null, text: null })).toEqual([]);
    expect(contrastWarnings({ accent: "#00d9ff", background: null, text: "#777777" })).toEqual([]);
    expect(contrastWarnings({ accent: null, background: "#ffffff", text: "#767676" })).toEqual([]);
    const warned = contrastWarnings({ accent: "#00d9ff", background: "#ffffff", text: "#777777" });
    expect(warned.map((w) => w.pair)).toEqual(["text-on-background", "accent-on-background"]);
    expect(warned[0]?.ratio).toBeLessThan(4.5);
  });
});
