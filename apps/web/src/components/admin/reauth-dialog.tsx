"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { authClient } from "../../lib/api/auth-client";
import { messages } from "../../lib/i18n/messages";
import { Notice } from "../forms/notice";

const m = messages.reauth;

/**
 * FR-AUT-15: the API asked for a recent sign-in. Modal (design: Dialog). Focus starts on the safe
 * choice, Tab stays inside, Escape cancels, and focus returns to where it was.
 * "Sign in again" ends this session first, then sends the owner to sign in and straight back.
 */
export function ReauthDialog({ returnTo, onCancel }: { returnTo: string; onCancel: () => void }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const opener = useRef<Element | null>(null);

  useEffect(() => {
    opener.current = document.activeElement;
    confirmRef.current?.focus();
    return () => {
      if (opener.current instanceof HTMLElement) opener.current.focus();
    };
  }, []);

  const confirm = async () => {
    setPending(true);
    setFailed(false);
    try {
      const { error } = await authClient.signOut();
      if (error) throw new Error("sign-out failed");
      router.replace(`/sign-in?reason=reauth&next=${encodeURIComponent(returnTo)}`);
      router.refresh();
    } catch {
      setFailed(true);
      setPending(false);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onCancel();
      return;
    }
    if (event.key !== "Tab") return;
    const first = confirmRef.current;
    const last = cancelRef.current;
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
    <div className="tp-overlay" onKeyDown={onKeyDown}>
      <div className="tp-dialog" role="dialog" aria-modal="true" aria-labelledby="reauth-title">
        <div>
          <h2 id="reauth-title" className="tp-subtitle">
            {m.title}
          </h2>
          <p className="tp-muted" style={{ marginTop: 8 }}>
            {m.detail}
          </p>
        </div>
        {failed ? <Notice tone="error" problem={m.failed} /> : null}
        <div className="tp-actions">
          <button
            ref={confirmRef}
            type="button"
            className="tp-btn"
            onClick={confirm}
            disabled={pending}
            aria-busy={pending || undefined}
          >
            {pending ? m.confirming : m.confirm}
          </button>
          <button
            ref={cancelRef}
            type="button"
            className="tp-btn tp-btn--secondary"
            onClick={onCancel}
            disabled={pending}
          >
            {m.cancel}
          </button>
        </div>
      </div>
    </div>
  );
}
