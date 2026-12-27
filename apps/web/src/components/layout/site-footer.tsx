// Contact details, social links, legal links and cookie preferences arrive with their pages
// (NAV, PGS, PRV). Until then the footer carries the copyright only.
export function SiteFooter() {
  return (
    <footer className="ds-footer">
      <div className="ds-footer__inner">
        <p>&copy; {new Date().getFullYear()} Tarakhuk Pukar</p>
      </div>
    </footer>
  );
}
