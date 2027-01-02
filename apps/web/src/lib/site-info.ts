import { DEFAULT_SITE_TIME_ZONE, SETTING_DEFAULTS } from "@app/shared";
import type { PublicMedia, PublicMenus, PublicSettings } from "./api/public";

export interface SiteInfo {
  name: string;
  brandMark: PublicMedia | null;
  contact: { email: string | null; phone: string | null; location: string | null };
  social: { label: string; url: string }[];
  cta: { label: string; target: string } | null;
  maintenanceMode: boolean;
  timeZone: string;
  menus: PublicMenus;
}

/** Used when the API cannot be reached: the site still shows a frame and the way home. */
const FALLBACK: SiteInfo = {
  name: SETTING_DEFAULTS.site.name,
  brandMark: null,
  contact: { email: null, phone: null, location: null },
  social: [],
  cta: null,
  maintenanceMode: false,
  timeZone: DEFAULT_SITE_TIME_ZONE,
  menus: { primary: [], footer: [] },
};

export function toSiteInfo(settings: PublicSettings | null, menus: PublicMenus | null): SiteInfo {
  const contact = settings?.contact;
  return {
    name: settings?.site?.name ?? FALLBACK.name,
    brandMark: settings?.brand?.brandMark ?? null,
    contact: {
      email: contact?.email ?? null,
      phone: contact?.phone ?? null,
      location: contact?.location ?? null,
    },
    social: contact?.social ?? [],
    cta: settings?.navigation?.cta ?? null,
    maintenanceMode: settings?.locale?.maintenanceMode ?? false,
    timeZone: settings?.locale?.timeZone ?? FALLBACK.timeZone,
    menus: menus ?? FALLBACK.menus,
  };
}
