import Link from "next/link";
import { format, messages } from "../../lib/i18n/messages";
import { isExternalPath } from "../../lib/nav";
import type { SiteInfo } from "../../lib/site-info";

const m = messages.site;

// Contact details, social links, the Owner's footer menu (legal pages appear here only while
// published) and the copyright (NAV-07). Cookie preferences arrive with consent (Phase 7).
export function SiteFooter({ site }: { site: SiteInfo }) {
  const { email, phone, location } = site.contact;
  const hasContact = Boolean(email || phone || location);
  return (
    <footer className="ds-footer">
      <div className="ds-footer__inner">
        {hasContact ? (
          <div>
            <h2 className="ds-footer__heading">{m.contactHeading}</h2>
            <ul className="ds-footer__list">
              {email ? (
                <li>
                  <a href={`mailto:${email}`}>{email}</a>
                </li>
              ) : null}
              {phone ? (
                <li>
                  <a href={`tel:${phone.replace(/[^+\d]/g, "")}`}>{phone}</a>
                </li>
              ) : null}
              {location ? <li>{location}</li> : null}
            </ul>
          </div>
        ) : null}
        {site.social.length > 0 ? (
          <div>
            <h2 className="ds-footer__heading">{m.socialHeading}</h2>
            <ul className="ds-footer__list">
              {site.social.map((link) => (
                <li key={link.url}>
                  <a href={link.url} target="_blank" rel="noopener noreferrer">
                    {link.label}
                    <span className="ds-sr-only"> {m.opensInNewTab}</span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {site.menus.footer.length > 0 ? (
          <nav aria-label={m.footerNav}>
            <ul className="ds-footer__list">
              {site.menus.footer.map((entry) => (
                <li key={entry.path + entry.label}>
                  {isExternalPath(entry.path) ? (
                    <a href={entry.path} target="_blank" rel="noopener noreferrer">
                      {entry.label}
                      <span className="ds-sr-only"> {m.opensInNewTab}</span>
                    </a>
                  ) : (
                    <Link href={entry.path}>{entry.label}</Link>
                  )}
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
        <p className="ds-footer__copy">
          {format(m.copyright, { year: String(new Date().getFullYear()), name: site.name })}
        </p>
      </div>
    </footer>
  );
}
