import Link from "next/link";
import { messages } from "../../lib/i18n/messages";

/** Where this page sits (NAV-09). The last step is the page itself and is not a link. */
export function Breadcrumbs({ trail }: { trail: { name: string; path: string }[] }) {
  return (
    <nav aria-label={messages.site.breadcrumbs} className="ds-crumbs">
      <ol>
        {trail.map((step, index) => {
          const last = index === trail.length - 1;
          return (
            <li key={step.path}>
              {last ? (
                <span aria-current="page">{step.name}</span>
              ) : (
                <Link href={step.path}>{step.name}</Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
