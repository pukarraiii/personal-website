import Link from "next/link";
import { format, messages } from "../../lib/i18n/messages";
import type { SiteInfo } from "../../lib/site-info";
import { Picture } from "../public/picture";
import { ButtonLink } from "../ui/button";
import { Wordmark } from "../ui/wordmark";
import { PrimaryNav } from "./primary-nav";

// Header per the design system: brand, the Owner's primary menu, one optional call to action
// (NAV-01..06, NAV-10). Only what the Owner has published is linked, so there are no dead links.
export function SiteHeader({ site }: { site: SiteInfo }) {
  const label = format(messages.site.homeLabel, { name: site.name });
  return (
    <header className="ds-header">
      <div className="ds-header__inner">
        {site.brandMark ? (
          // FR-NAV-01, 02: the brand mark and the name, both linking to Home.
          <Link href="/" className="ds-wordmark ds-wordmark--mark" aria-label={label}>
            <Picture
              media={{ ...site.brandMark, alt: "", decorative: true }}
              priority
              sizes="160px"
              className="ds-brandmark"
            />
            {site.name}
          </Link>
        ) : (
          <Wordmark name={site.name} />
        )}
        <div className="ds-header__menu">
          <PrimaryNav entries={site.menus.primary} />
          {site.cta ? (
            <ButtonLink href={site.cta.target} className="ds-header__cta">
              {site.cta.label}
            </ButtonLink>
          ) : null}
        </div>
      </div>
    </header>
  );
}
