"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { AccountUser, SessionPolicy } from "../../lib/api/account";
import { authClient } from "../../lib/api/auth-client";
import { messages } from "../../lib/i18n/messages";
import { useTheme } from "../auth/use-theme";
import { Notice } from "../forms/notice";
import { NavDrawer } from "./nav-drawer";
import { NavLinks } from "./side-nav";
import { SessionWatch } from "./session-watch";

const m = messages.menu;

/** What the pages pass in from the server-side session check. `null` when the API was unreachable. */
export interface FrameAccount {
  user: Pick<AccountUser, "name">;
  session: SessionPolicy;
}

// The Dashboard frame (design: TopBar, SideNav): a top bar with the Account menu, the side
// navigation (a drawer below 1024 px) and one content column. It also looks after the session
// (SessionWatch). While a menu or the drawer is open the page under it cannot be reached.
export function AdminFrame({
  account,
  title,
  wide = false,
  children,
}: {
  account: FrameAccount | null;
  title: string;
  wide?: boolean;
  children: ReactNode;
}) {
  const router = useRouter();
  const { className, light, toggle } = useTheme();
  const [open, setOpen] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [signOutFailed, setSignOutFailed] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const burger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        menuButton.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const closeDrawer = () => {
    setDrawer(false);
    burger.current?.focus();
  };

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
        <button
          ref={burger}
          type="button"
          className="tp-iconbtn"
          aria-label={messages.nav.open}
          aria-expanded={drawer}
          aria-controls="nav-drawer"
          onClick={() => setDrawer(true)}
        >
          <svg className="tp-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 7h16M4 12h16M4 17h16" />
          </svg>
        </button>
        <Link href="/admin" className="tp-brand" aria-label={`${messages.brand}, ${m.dashboard}`}>
          <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
            <rect x="1" y="1" width="30" height="30" rx="6" />
            <path d="M8 10h10M13 10v13M20 23V14h2.5a3 3 0 0 1 0 6H20" />
          </svg>
          <span>{messages.brand}</span>
        </Link>
        <button
          ref={menuButton}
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
          // A transparent layer behind the menu: a click outside closes it (design: TopBar).
          <div className="tp-menu-scrim" aria-hidden="true" onClick={() => setOpen(false)} />
        ) : null}
        {open ? (
          <div id="account-menu" className="tp-menu">
            <div className="tp-menu__name">{account?.user.name ?? ""}</div>
            <Link href="/admin/account" className="tp-menu__item" onClick={() => setOpen(false)}>
              {m.settings}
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
      {drawer ? (
        <div id="nav-drawer">
          <NavDrawer onClose={closeDrawer} />
        </div>
      ) : null}
      <div className="tp-body">
        <nav className="tp-nav" aria-label={messages.nav.label}>
          <NavLinks />
        </nav>
        {/* While a menu or the drawer is open the page under it cannot be reached. */}
        <main id="main" className="tp-main" inert={open || drawer}>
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
      {account ? <SessionWatch policy={account.session} /> : null}
    </div>
  );
}
