import { PublicShell } from "../components/layout/public-shell";
import { ButtonLink } from "../components/ui/button";

// System page (PGS): a visitor reached an address that does not exist.
export default function NotFound() {
  return (
    <PublicShell>
      <section className="ds-section">
        <div className="ds-container">
          <div className="ds-prose">
            <p className="ds-eyebrow">Error 404</p>
            <h1 className="t-display mt-4">
              404<span className="ds-caret">_</span>
            </h1>
            <h2 className="t-h2 mt-6">This page could not be found</h2>
            <p className="t-body-lg mt-4 text-text-2">
              The address may have changed or the page may have been removed. Go back to the home
              page to continue.
            </p>
            <p className="mt-8">
              <ButtonLink href="/">Go to the home page</ButtonLink>
            </p>
          </div>
        </div>
      </section>
    </PublicShell>
  );
}
