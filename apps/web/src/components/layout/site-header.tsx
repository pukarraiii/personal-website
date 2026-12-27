import Link from "next/link";
import { Wordmark } from "../ui/wordmark";

// Header per the design system: brand, primary menu. The primary menu and the single call to
// action grow with the pages (NAV); only pages that exist are linked, so there are no dead links.
export function SiteHeader() {
  return (
    <header className="ds-header">
      <div className="ds-header__inner">
        <Wordmark />
        <nav className="ds-nav" aria-label="Primary">
          <Link href="/" aria-current="page">
            Home
          </Link>
        </nav>
      </div>
    </header>
  );
}
