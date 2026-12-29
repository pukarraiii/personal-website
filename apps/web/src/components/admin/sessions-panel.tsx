"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { adminRequest } from "../../lib/api/admin-client";
import type { SessionRow } from "../../lib/api/account";
import { formatDateTime } from "../../lib/format-date";
import { messages } from "../../lib/i18n/messages";
import { Notice } from "../forms/notice";

const m = messages.account.sessions;

// FR-AUT-14: see where the account is signed in and end any session. Ending a session needs no
// fresh sign-in because it only ever reduces access.
export function SessionsPanel({ sessions }: { sessions: SessionRow[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const others = sessions.filter((s) => !s.current);

  const run = async (key: string, path: string, success: string) => {
    setBusy(key);
    setDone(null);
    setFailed(false);
    const result = await adminRequest("POST", path);
    setBusy(null);
    if (!result.ok) return setFailed(true);
    setDone(success);
    router.refresh();
  };

  return (
    <>
      <div aria-live="polite">
        {failed ? <Notice tone="error" problem={m.endFailed} /> : null}
        {done ? <Notice tone="success" title={done} /> : null}
      </div>
      <table className="tp-table" style={{ marginTop: failed || done ? 16 : 0 }}>
        <thead>
          <tr>
            <th scope="col">{m.device}</th>
            <th scope="col">{m.signedIn}</th>
            <th scope="col">{m.lastActive}</th>
            <th scope="col">
              <span className="sr-only">{m.end}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {sessions.map((s) => (
            <tr key={s.id}>
              <th scope="row">{s.device}</th>
              <td data-label={m.signedIn}>{formatDateTime(s.createdAt)}</td>
              <td data-label={m.lastActive}>{formatDateTime(s.lastActiveAt)}</td>
              <td>
                {s.current ? (
                  <span className="tp-muted">{m.thisOne}</span>
                ) : (
                  <button
                    type="button"
                    className="tp-btn tp-btn--secondary tp-btn--small tp-btn--inline"
                    disabled={busy !== null}
                    aria-busy={busy === s.id || undefined}
                    aria-label={`${m.end}: ${s.device}, ${formatDateTime(s.createdAt)}`}
                    onClick={() => run(s.id, `/account/sessions/${s.id}/revoke`, m.oneEnded)}
                  >
                    {busy === s.id ? m.ending : m.end}
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {others.length === 0 ? (
        <p className="tp-muted" style={{ marginTop: 12 }}>
          {m.none}
        </p>
      ) : (
        <div style={{ marginTop: 16 }}>
          <button
            type="button"
            className="tp-btn tp-btn--secondary"
            disabled={busy !== null}
            aria-busy={busy === "others" || undefined}
            onClick={() => run("others", "/account/sessions/revoke-others", m.othersEnded)}
          >
            {busy === "others" ? m.ending : m.endOthers}
          </button>
        </div>
      )}
    </>
  );
}
