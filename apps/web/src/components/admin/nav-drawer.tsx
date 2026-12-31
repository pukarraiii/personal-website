"use client";

import { useEffect, useRef, type KeyboardEvent } from "react";
import { messages } from "../../lib/i18n/messages";
import { NavLinks } from "./side-nav";

const FOCUSABLE = "a[href], button:not([disabled])";

/**
 * The navigation as a drawer below 1024 px (design: SideNav). Focus starts on Close, Tab stays
 * inside, Escape and a click outside close it, and focus returns to the menu button.
 */
export function NavDrawer({ onClose }: { onClose: () => void }) {
  const drawer = useRef<HTMLElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeButton.current?.focus();
  }, []);

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== "Tab" || !drawer.current) return;
    const items = [...drawer.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const first = items[0];
    const last = items[items.length - 1];
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <>
      <div className="tp-drawer-scrim" aria-hidden="true" onClick={onClose} />
      <nav
        ref={drawer}
        className="tp-drawer"
        aria-label={messages.nav.drawerLabel}
        onKeyDown={onKeyDown}
      >
        <div className="tp-drawer__top">
          <button ref={closeButton} type="button" className="tp-textbtn" onClick={onClose}>
            {messages.nav.close}
          </button>
        </div>
        <NavLinks onNavigate={onClose} />
      </nav>
    </>
  );
}
