"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { isCurrentPath, isExternalPath } from "../../lib/nav";
import { messages } from "../../lib/i18n/messages";

export interface NavEntry {
  label: string;
  path: string;
}

const m = messages.site;

/**
 * The Owner's primary menu (NAV-01..06). Without script the links simply show; once the page is
 * running, a button collapses them on narrow screens and says whether the menu is open.
 */
export function PrimaryNav({ entries }: { entries: NavEntry[] }) {
  const pathname = usePathname();
  const id = useId();
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => setReady(true), []);
  // A new page closes the menu.
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  if (entries.length === 0) return null;
  return (
    <>
      {ready ? (
        <button
          type="button"
          className="ds-nav-toggle"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? m.menuClose : m.menuOpen}
        </button>
      ) : null}
      <nav
        id={id}
        className="ds-nav"
        aria-label={m.primaryNav}
        data-collapsible={ready ? "true" : undefined}
        data-open={open ? "true" : "false"}
      >
        {entries.map((entry) => {
          const external = isExternalPath(entry.path);
          const current = isCurrentPath(entry.path, pathname);
          return external ? (
            <a
              key={entry.path + entry.label}
              href={entry.path}
              target="_blank"
              rel="noopener noreferrer"
            >
              {entry.label}
              <span className="ds-sr-only"> {m.opensInNewTab}</span>
            </a>
          ) : (
            <Link
              key={entry.path + entry.label}
              href={entry.path}
              {...(current ? { "aria-current": "page" as const } : {})}
            >
              {entry.label}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
