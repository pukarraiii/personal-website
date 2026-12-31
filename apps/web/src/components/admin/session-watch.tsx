"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { adminRequest } from "../../lib/api/admin-client";
import type { SessionPolicy } from "../../lib/api/account";
import { authClient } from "../../lib/api/auth-client";
import { format, messages, type Problem } from "../../lib/i18n/messages";
import { withNext } from "../../lib/safe-next";
import { Notice } from "../forms/notice";
import { Modal } from "./modal";

const m = messages.session;
const TICK_MS = 5_000;
const ACTIVITY_EVENTS = ["pointerdown", "keydown", "touchstart", "wheel"] as const;

type Phase = "ok" | "warn" | "ended";

function minutesText(secondsLeft: number): string {
  if (secondsLeft < 60) return m.minutes.under;
  const minutes = Math.ceil(secondsLeft / 60);
  return minutes === 1 ? m.minutes.one : format(m.minutes.many, { count: String(minutes) });
}

/**
 * FR-AUT-13: looks after the session while the Dashboard is open. The numbers come from the API.
 * - While the Owner is active, the session is renewed at most every few minutes.
 * - A few minutes before it would end for lack of activity, asks "Stay signed in?".
 * - If it has ended, says so and offers to sign in again, returning to the same page.
 * Times are compared with the clock, not counted, so a sleeping laptop or a background tab is
 * handled correctly when it wakes.
 */
export function SessionWatch({ policy }: { policy: SessionPolicy }) {
  const router = useRouter();
  const pathname = usePathname();
  const [phase, setPhase] = useState<Phase>("ok");
  const [secondsLeft, setSecondsLeft] = useState(policy.warnBeforeSeconds);
  const [pending, setPending] = useState<"stay" | "signout" | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const phaseRef = useRef<Phase>("ok");
  const lastContact = useRef(Date.now());
  const active = useRef(false);
  const busy = useRef(false);

  const enter = useCallback((next: Phase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  /** Asks the API for the account: that renews the session, or learns that it has ended. */
  const renew = useCallback(async (): Promise<"ok" | "ended" | "failed"> => {
    if (busy.current) return "failed";
    busy.current = true;
    try {
      const result = await adminRequest("GET", "/account/me");
      if (result.ok) {
        lastContact.current = Date.now();
        active.current = false;
        setProblem(null);
        enter("ok");
        return "ok";
      }
      if (result.status === 401 || result.status === 403) {
        enter("ended");
        return "ended";
      }
      return "failed";
    } finally {
      busy.current = false;
    }
  }, [enter]);

  useEffect(() => {
    const markActive = () => {
      active.current = true;
    };
    const tick = async () => {
      if (phaseRef.current === "ended") return;
      const since = (Date.now() - lastContact.current) / 1000;
      if (since >= policy.idleSeconds) {
        // Time is up by our clock. Ask the server: it may have been renewed from another tab.
        const result = await renew();
        if (result === "failed") {
          setSecondsLeft(0);
          setProblem(m.refreshFailed);
          enter("warn");
        }
        return;
      }
      if (phaseRef.current === "ok" && active.current && since >= policy.refreshEverySeconds) {
        await renew();
        return;
      }
      if (since >= policy.idleSeconds - policy.warnBeforeSeconds) {
        setSecondsLeft(Math.max(0, Math.ceil(policy.idleSeconds - since)));
        if (phaseRef.current === "ok") enter("warn");
      }
    };
    const timer = setInterval(() => void tick(), TICK_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") void tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    for (const name of ACTIVITY_EVENTS)
      window.addEventListener(name, markActive, { passive: true });
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      for (const name of ACTIVITY_EVENTS) window.removeEventListener(name, markActive);
    };
  }, [policy, renew, enter]);

  const stay = async () => {
    setPending("stay");
    setProblem(null);
    const result = await renew();
    setPending(null);
    if (result === "failed") setProblem(m.refreshFailed);
  };

  const signOut = async () => {
    setPending("signout");
    setProblem(null);
    try {
      const { error } = await authClient.signOut();
      if (error) throw new Error("sign-out failed");
      router.replace("/sign-in?reason=signed-out");
      router.refresh();
    } catch {
      setProblem(messages.problems.signOutFailed);
      setPending(null);
    }
  };

  if (phase === "warn") {
    return (
      <Modal titleId="stay-title" onEscape={() => void stay()}>
        <div>
          <h2 id="stay-title" className="tp-subtitle">
            {m.stayTitle}
          </h2>
          <p className="tp-muted" style={{ marginTop: 8 }}>
            {format(m.stayDetail, { minutes: minutesText(secondsLeft) })}
          </p>
        </div>
        {problem ? <Notice tone="error" problem={problem} /> : null}
        <div className="tp-actions">
          <button
            type="button"
            className="tp-btn"
            data-autofocus
            onClick={() => void stay()}
            disabled={pending !== null}
            aria-busy={pending === "stay" || undefined}
          >
            {pending === "stay" ? m.staying : m.stay}
          </button>
          <button
            type="button"
            className="tp-btn tp-btn--secondary"
            onClick={() => void signOut()}
            disabled={pending !== null}
          >
            {m.signOut}
          </button>
        </div>
      </Modal>
    );
  }

  if (phase === "ended") {
    return (
      <Modal titleId="ended-title" solid>
        <div>
          <h2 id="ended-title" className="tp-subtitle">
            {m.endedTitle}
          </h2>
          <p className="tp-muted" style={{ marginTop: 8 }}>
            {m.endedDetail}
          </p>
        </div>
        <div className="tp-actions">
          <button
            type="button"
            className="tp-btn"
            data-autofocus
            onClick={() => router.replace(withNext("/sign-in?reason=expired", pathname))}
          >
            {m.endedConfirm}
          </button>
        </div>
      </Modal>
    );
  }
  return null;
}
