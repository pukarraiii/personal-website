import Link from "next/link";

// No logo has been supplied (OI-02): the site name is text followed by an accent underscore.
export function Wordmark({
  href = "/",
  name = "Tarakhuk Pukar",
}: {
  href?: string;
  name?: string;
}) {
  return (
    <Link href={href} className="ds-wordmark" aria-label={`${name}, home`}>
      {name}
      <span aria-hidden="true">_</span>
    </Link>
  );
}
