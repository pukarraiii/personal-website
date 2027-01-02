import type { Metadata } from "next";
import { Wordmark } from "../../components/ui/wordmark";
import { messages } from "../../lib/i18n/messages";
import { loadSite } from "../../lib/public-site";

const m = messages.site.maintenance;

export const metadata: Metadata = { title: m.title, robots: { index: false, follow: false } };

// PGS-07: shown, with status 503, while maintenance mode is on. proxy.ts sends visitors here.
// FR-PGS-07: shows the Owner's contact details. Has no menu: nothing to link to while updating.
export default async function MaintenancePage() {
  const site = await loadSite();
  return (
    <>
      <header className="ds-header">
        <div className="ds-header__inner">
          <Wordmark name={site.name} />
        </div>
      </header>
      <main id="main" className="flex-1">
        <section className="ds-section">
          <div className="ds-container">
            <div className="ds-prose">
              <p className="ds-eyebrow">{m.eyebrow}</p>
              <h1 className="t-h1 mt-4">{m.title}</h1>
              <p className="t-body-lg mt-4 text-text-2">{m.body}</p>
              {site.contact.email || site.contact.phone || site.contact.location ? (
                <>
                  <h2 className="t-h2 mt-8">{m.contact}</h2>
                  <ul className="ds-footer__list mt-4">
                    {site.contact.email ? (
                      <li>
                        <a href={`mailto:${site.contact.email}`}>{site.contact.email}</a>
                      </li>
                    ) : null}
                    {site.contact.phone ? (
                      <li>
                        <a href={`tel:${site.contact.phone.replace(/[^+\d]/g, "")}`}>
                          {site.contact.phone}
                        </a>
                      </li>
                    ) : null}
                    {site.contact.location ? <li>{site.contact.location}</li> : null}
                  </ul>
                </>
              ) : null}
            </div>
          </div>
        </section>
      </main>
    </>
  );
}
