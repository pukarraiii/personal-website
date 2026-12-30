"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { authClient } from "../../lib/api/auth-client";
import { messages } from "../../lib/i18n/messages";
import { useTheme } from "../auth/use-theme";
import { Notice } from "../forms/notice";

const m = messages.menu;

// The Dashboard's top bar (design: TopBar) and one content column. Phase 2 adds the side
// navigation to this frame. Escape closes the menu and returns focus to its button.
export function AdminFrame({
  name,
  title,
  wide = false,
  children,
}: {
  name: string;
  title: string;
  wide?: boolean;
  children: ReactNode;
}) {
  const router = useRouter();
  const { className, light, toggle } = useTheme();
  const [open, setOpen] = useState(false);
  const [signOutFailed, setSignOutFailed] = useState(false);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  // Say "signed out" only once the server has ended the session.
  const signOut = async () => {
    setSignOutFailed(false);
    try {
      const { error } = await authClient.signOut();
      if (error) throw new Error("sign-out failed");
      router.replace("/sign-in?reason=signed-out");
      router.refresh();
    } catch {
      setSignOutFailed(true);
      setOpen(false);
    }
  };

  return (
    <div className={`tp tp-admin ${className}`.trim()}>
      <header className="tp-topbar">
        <Link href="/admin" className="tp-brand" aria-label={`${messages.brand}, ${m.dashboard}`}>
          <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
            <rect x="1" y="1" width="30" height="30" rx="6" />
            <path d="M8 10h10M13 10v13M20 23V14h2.5a3 3 0 0 1 0 6H20" />
          </svg>
          <span>{messages.brand}</span>
        </Link>
        <button
          ref={button}
          type="button"
          className="tp-accountbtn"
          aria-expanded={open}
          aria-controls="account-menu"
          onClick={() => setOpen((v) => !v)}
        >
          {m.account}
          <svg className="tp-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="m7 10 5 5 5-5" />
          </svg>
        </button>
        {open ? (
          // A transparent layer behind the menu: a click outside closes it, and the page under it
          // cannot be clicked by accident (design: TopBar).
          <div className="tp-menu-scrim" aria-hidden="true" onClick={() => setOpen(false)} />
        ) : null}
        {open ? (
          <div id="account-menu" className="tp-menu">
            <div className="tp-menu__name">{name}</div>
            <Link href="/admin/settings" className="tp-menu__item" onClick={() => setOpen(false)}>
              {m.generalSettings}
            </Link>
            <Link href="/admin/account" className="tp-menu__item" onClick={() => setOpen(false)}>
              {m.settings}
            </Link>
            <Link href="/admin/audit" className="tp-menu__item" onClick={() => setOpen(false)}>
              {m.audit}
            </Link>
            <button type="button" className="tp-menu__item" onClick={toggle}>
              {light ? messages.common.themeToDark : messages.common.themeToLight}
            </button>
            <button type="button" className="tp-menu__item" onClick={signOut}>
              {m.signOut}
            </button>
          </div>
        ) : null}
      </header>
      {/* While the menu is open the page under it cannot be reached (mouse, keyboard or screen reader). */}
      <main id="main" className="tp-main" inert={open}>
        <div className={wide ? "tp-content tp-content--wide" : "tp-content"}>
          <h1 className="tp-page-title">{title}</h1>
          {signOutFailed ? (
            <div style={{ marginBottom: 20 }}>
              <Notice tone="error" problem={messages.problems.signOutFailed} />
            </div>
          ) : null}
          {children}
        </div>
      </main>
    </div>
  );
}
