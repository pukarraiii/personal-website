import { messages } from "../../lib/i18n/messages";

const m = messages.nav;

export interface NavLinkItem {
  href: string;
  label: string;
}
export interface NavGroup {
  /** Shown above the links; the Overview stands alone, without one. */
  heading: string | null;
  items: NavLinkItem[];
}

// Only pages that exist are listed (no placeholders for later modules). Each phase adds its own
// entries: Content items and Enquiries arrive with Phases 4 and 6.
export const NAV_GROUPS: NavGroup[] = [
  { heading: null, items: [{ href: "/admin", label: m.overview }] },
  {
    heading: m.contentGroup,
    items: [
      { href: "/admin/home", label: m.home },
      { href: "/admin/profile", label: m.profile },
      { href: "/admin/content/project", label: m.projects },
      { href: "/admin/content/service", label: m.services },
      { href: "/admin/content/testimonial", label: m.testimonials },
      { href: "/admin/content/page", label: m.pages },
      { href: "/admin/menus", label: m.menus },
      { href: "/admin/redirects", label: m.redirects },
      { href: "/admin/taxonomy", label: m.taxonomy },
      { href: "/admin/media", label: m.mediaLibrary },
    ],
  },
  {
    heading: m.settingsGroup,
    items: [
      { href: "/admin/settings", label: m.generalSettings },
      { href: "/admin/account", label: m.accountSettings },
    ],
  },
  { heading: m.recordsGroup, items: [{ href: "/admin/audit", label: m.auditLog }] },
];
