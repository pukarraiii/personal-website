import { PublicShell } from "../components/layout/public-shell";
import { ButtonLink } from "../components/ui/button";
import { messages } from "../lib/i18n/messages";
import { loadSite } from "../lib/public-site";
import Link from "next/link";

const m = messages.site.notFound;

// System page (PGS): a visitor reached an address that does not exist. Links to the main sections
// come from the Owner's menu, so none of them is dead.
export default async function NotFound() {
  const site = await loadSite();
  return (
    <PublicShell>
      <section className="ds-section">
        <div className="ds-container">
          <div className="ds-prose">
            <p className="ds-eyebrow">{m.eyebrow}</p>
            <h1 className="t-display mt-4">
              404<span className="ds-caret">_</span>
            </h1>
            <h2 className="t-h2 mt-6">{m.title}</h2>
            <p className="t-body-lg mt-4 text-text-2">{m.body}</p>
            <p className="mt-8">
              <ButtonLink href="/">{m.home}</ButtonLink>
            </p>
            {site.menus.primary.filter((e) => !/^https?:/i.test(e.path) && e.path !== "/").length >
            0 ? (
              <ul className="ds-linklist">
                {site.menus.primary
                  .filter((entry) => !/^https?:/i.test(entry.path) && entry.path !== "/")
                  .map((entry) => (
                    <li key={entry.path}>
                      <Link href={entry.path}>{entry.label}</Link>
                    </li>
                  ))}
              </ul>
            ) : null}
          </div>
        </div>
      </section>
    </PublicShell>
  );
}
