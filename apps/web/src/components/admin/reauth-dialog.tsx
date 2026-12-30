"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "../../lib/api/auth-client";
import { messages } from "../../lib/i18n/messages";
import { Notice } from "../forms/notice";
import { Modal } from "./modal";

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

  return (
    <Modal titleId="reauth-title" onEscape={onCancel}>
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
          type="button"
          className="tp-btn"
          data-autofocus
          onClick={confirm}
          disabled={pending}
          aria-busy={pending || undefined}
        >
          {pending ? m.confirming : m.confirm}
        </button>
        <button
          type="button"
          className="tp-btn tp-btn--secondary"
          onClick={onCancel}
          disabled={pending}
        >
          {m.cancel}
        </button>
      </div>
    </Modal>
  );
}
