"use client";

import { useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";

const FOCUSABLE =
  'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * The one modal dialog (design: Dialog). `aria-modal`, focus starts on the safe choice (the element
 * marked `data-autofocus`, else the first control), Tab stays inside, Escape runs `onEscape` (omit it
 * to make Escape do nothing, as the design wants when work could be lost), and focus returns to
 * where it was on close. `solid` covers the page completely.
 */
export function Modal({
  titleId,
  onEscape,
  solid = false,
  wide = false,
  children,
}: {
  titleId: string;
  onEscape?: (() => void) | undefined;
  solid?: boolean;
  /** A larger panel, for lists. */
  wide?: boolean;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);

  useEffect(() => {
    opener.current = document.activeElement;
    const start =
      dialog.current?.querySelector<HTMLElement>("[data-autofocus]") ??
      dialog.current?.querySelector<HTMLElement>(FOCUSABLE);
    start?.focus();
    return () => {
      if (opener.current instanceof HTMLElement) opener.current.focus();
    };
  }, []);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      if (onEscape) {
        event.preventDefault();
        onEscape();
      }
      return;
    }
    if (event.key !== "Tab" || !dialog.current) return;
    const items = [...dialog.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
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
    <div className={solid ? "tp-overlay tp-overlay--solid" : "tp-overlay"} onKeyDown={onKeyDown}>
      <div
        ref={dialog}
        className={wide ? "tp-dialog tp-dialog--wide" : "tp-dialog"}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        {children}
      </div>
    </div>
  );
}
