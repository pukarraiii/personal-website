import { z } from "zod";
import { DEFAULT_SITE_TIME_ZONE } from "./time.js";

// Site settings (FR-SET-01, 02, 06, 07; NFR-FLX-03). One value per key, each with its own strict
// schema, shared by the Dashboard form and the API. Nothing here invents Owner content: colours,
// contact details and social links start empty (BR-07, OI-02).

export const SETTING_KEYS = [
  "site",
  "theme",
  "contact",
  "locale",
  "profile",
  "navigation",
] as const;
export type SettingKey = (typeof SETTING_KEYS)[number];
export const settingKeySchema = z.enum(SETTING_KEYS);

/** A blank form field means "not set"; other text is trimmed before it is checked. */
const blankToNull = (value: unknown) => {
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
};

const optionalText = (max: number) =>
  z.preprocess(blankToNull, z.string().trim().max(max, "too_long").nullable());

const HEX = /^#[0-9a-fA-F]{6}$/;
const optionalColour = z.preprocess(
  blankToNull,
  z
    .string()
    .trim()
    .regex(HEX, "invalid")
    .transform((hex) => hex.toLowerCase())
    .nullable(),
);

// ---------- Typefaces ----------

/**
 * The typefaces the theme offers (FR-SET-01). A short technical list, **proposed**: the Owner has
 * not yet chosen brand typefaces (OI-02).
 */
export const THEME_FONTS = [
  { id: "inter", label: "Inter" },
  { id: "system", label: "System fonts" },
] as const;
export const THEME_FONT_IDS = THEME_FONTS.map((font) => font.id) as [
  (typeof THEME_FONTS)[number]["id"],
  ...(typeof THEME_FONTS)[number]["id"][],
];

// ---------- Weekdays ----------

export const WEEKDAYS = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"] as const;
export type Weekday = (typeof WEEKDAYS)[number];

function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

// ---------- Schemas ----------

/** A library item chosen for the site (FR-SET-01). The same `{ mediaId }` shape is used everywhere, so "where used" finds it. */
export const mediaRefSchema = z.object({ mediaId: z.uuid("invalid") }).strict();

export const siteSettingSchema = z
  .object({
    name: z.string().trim().min(1, "required").max(80, "too_long"),
    /** Left out = unchanged; null = none. Keeps a save of the name from clearing them. */
    brandMark: mediaRefSchema.nullable().optional(),
    siteIcon: mediaRefSchema.nullable().optional(),
  })
  .strict();

export const themeSettingSchema = z
  .object({
    /** Overrides for the neutral theme. Empty means the theme's own colour. */
    accent: optionalColour,
    background: optionalColour,
    text: optionalColour,
    fontId: z.enum(THEME_FONT_IDS),
  })
  .strict();

const socialLinkSchema = z
  .object({
    label: z.string().trim().min(1, "required").max(40, "too_long"),
    url: z
      .string()
      .trim()
      .max(200, "too_long")
      .pipe(z.url("invalid"))
      .refine((url) => url.startsWith("https://"), "https_only"),
  })
  .strict();

export const contactSettingSchema = z
  .object({
    email: z.preprocess(blankToNull, z.email("invalid").max(254, "too_long").nullable()),
    phone: z.preprocess(
      blankToNull,
      z
        .string()
        .trim()
        .regex(/^[+0-9()\s-]{5,30}$/, "invalid")
        .nullable(),
    ),
    location: optionalText(120),
    social: z.array(socialLinkSchema).max(10, "too_many"),
  })
  .strict();

export const localeSettingSchema = z
  .object({
    timeZone: z
      .string()
      .trim()
      .min(1, "required")
      .max(64, "too_long")
      .refine(isTimeZone, "invalid"),
    workingDays: z
      .array(z.enum(WEEKDAYS))
      .max(7)
      .refine((days) => new Set(days).size === days.length, "duplicate"),
    maintenanceMode: z.boolean(),
  })
  .strict();

/** The parts of the About page (FR-ABT-*). The profile entry kinds use the same words. */
export const PROFILE_SECTIONS = [
  "ABOUT",
  "SKILL",
  "EXPERIENCE",
  "EDUCATION",
  "CERTIFICATION",
] as const;
export type ProfileSection = (typeof PROFILE_SECTIONS)[number];

/** FR-PFM-03: sections the Owner has hidden. A hidden section leaves no placeholder (FR-ABT-06). */
export const profileSettingSchema = z
  .object({
    hidden: z
      .array(z.enum(PROFILE_SECTIONS))
      .max(PROFILE_SECTIONS.length)
      .refine((list) => new Set(list).size === list.length, "duplicate"),
  })
  .strict();

/** FR-NAV-10: the one call-to-action button in the header. Empty until the Owner sets it. */
export const navigationSettingSchema = z
  .object({
    cta: z
      .object({
        label: z.string().trim().min(1, "required").max(30, "too_long"),
        target: z
          .string()
          .trim()
          .max(500, "too_long")
          .refine(
            (v) =>
              (v.startsWith("/") && !v.startsWith("//") && !/\s|\\/.test(v)) ||
              /^https:\/\/\S+$/.test(v),
            "invalid",
          ),
      })
      .strict()
      .nullable(),
  })
  .strict();

export const SETTING_SCHEMAS = {
  site: siteSettingSchema,
  theme: themeSettingSchema,
  contact: contactSettingSchema,
  locale: localeSettingSchema,
  profile: profileSettingSchema,
  navigation: navigationSettingSchema,
} as const;

export type SiteSetting = z.infer<typeof siteSettingSchema>;
export type ThemeSetting = z.infer<typeof themeSettingSchema>;
export type ContactSetting = z.infer<typeof contactSettingSchema>;
export type LocaleSetting = z.infer<typeof localeSettingSchema>;
export type ProfileSetting = z.infer<typeof profileSettingSchema>;
export type NavigationSetting = z.infer<typeof navigationSettingSchema>;
export type SettingValues = {
  site: SiteSetting;
  theme: ThemeSetting;
  contact: ContactSetting;
  locale: LocaleSetting;
  profile: ProfileSetting;
  navigation: NavigationSetting;
};

/**
 * What each setting is before the Owner changes it. Colours, contact details and social links are
 * empty: the Owner supplies them. The site name is the confirmed brand name. The working week is
 * Nepal's (Sunday to Friday), a **proposed** default.
 */
export const SETTING_DEFAULTS: SettingValues = {
  site: { name: "Tarakhuk Pukar" },
  theme: { accent: null, background: null, text: null, fontId: "inter" },
  contact: { email: null, phone: null, location: null, social: [] },
  locale: {
    timeZone: DEFAULT_SITE_TIME_ZONE,
    workingDays: ["SUN", "MON", "TUE", "WED", "THU", "FRI"],
    maintenanceMode: false,
  },
  profile: { hidden: [] },
  navigation: { cta: null },
};

/**
 * The settings a visitor may be told. Listed explicitly: a key added later (notification
 * addresses, retention periods) stays private until someone decides it is public.
 */
export const PUBLIC_SETTING_KEYS: readonly SettingKey[] = [
  "site",
  "theme",
  "contact",
  "locale",
  "profile",
  "navigation",
];

// ---------- Contrast (FR-SET-07) ----------

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return (
    0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255)
  );
}

/** WCAG contrast ratio between two #rrggbb colours, from 1 to 21. */
export function contrastRatio(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

/** Minimum ratio for normal-size text at WCAG 2.2 level AA. */
export const MIN_TEXT_CONTRAST = 4.5;

export interface ContrastWarning {
  /** The colours that do not work together, e.g. "text-on-background". */
  pair: "text-on-background" | "accent-on-background";
  ratio: number;
}

/**
 * Warns (never blocks) when chosen colours would be hard to read (FR-SET-07). Only pairs where both
 * colours are set are checked: an unset colour uses the theme's own, which is already checked.
 */
export function contrastWarnings(
  theme: Pick<ThemeSetting, "accent" | "background" | "text">,
): ContrastWarning[] {
  const warnings: ContrastWarning[] = [];
  const check = (pair: ContrastWarning["pair"], foreground: string | null) => {
    if (!foreground || !theme.background) return;
    const ratio = Math.round(contrastRatio(foreground, theme.background) * 100) / 100;
    if (ratio < MIN_TEXT_CONTRAST) warnings.push({ pair, ratio });
  };
  check("text-on-background", theme.text);
  check("accent-on-background", theme.accent);
  return warnings;
}
