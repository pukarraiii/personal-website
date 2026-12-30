"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_GROUPS } from "./nav-items";

/** The navigation links (design: SideNav). The current page is marked with `aria-current`. */
export function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <>
      {NAV_GROUPS.map((group, index) => (
        <div key={group.heading ?? `group-${index}`}>
          {group.heading ? <div className="tp-nav__group">{group.heading}</div> : null}
          {group.items.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="tp-nav__link"
              aria-current={pathname === item.href ? "page" : undefined}
              onClick={onNavigate}
            >
              {item.label}
            </Link>
          ))}
        </div>
      ))}
    </>
  );
}
