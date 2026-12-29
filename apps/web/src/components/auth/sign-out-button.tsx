"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "../../lib/api/auth-client";
import { messages } from "../../lib/i18n/messages";
import { Notice } from "../forms/notice";

const m = messages.dashboard;

export function SignOutButton() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  // Say "signed out" only once the server has ended the session.
  const signOut = async () => {
    setPending(true);
    setFailed(false);
    try {
      const { error } = await authClient.signOut();
      if (error) throw new Error("sign-out failed");
      router.replace("/sign-in?reason=signed-out");
      router.refresh();
    } catch {
      setFailed(true);
      setPending(false);
    }
  };

  return (
    <>
      {failed ? <Notice tone="error" problem={messages.problems.signOutFailed} /> : null}
      <button
        type="button"
        className={failed ? "tp-btn" : "tp-btn tp-btn--secondary"}
        onClick={signOut}
        disabled={pending}
        aria-busy={pending || undefined}
      >
        {pending ? m.signingOut : failed ? messages.common.tryAgain : m.signOut}
      </button>
    </>
  );
}
