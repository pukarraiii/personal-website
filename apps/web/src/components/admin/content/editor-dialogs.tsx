"use client";

import { useEffect, useState } from "react";
import { adminRequest } from "../../../lib/api/admin-client";
import { nepalLocalToIso, type ContentItem, type ContentVersionRow } from "../../../lib/content";
import { formatDateTime } from "../../../lib/format-date";
import { format, messages } from "../../../lib/i18n/messages";
import { Notice } from "../../forms/notice";
import { Modal } from "../modal";
import { ProblemsPanel } from "./problems-panel";

const m = messages.content;

// FR-CNT-04, 05: a time typed in Nepal time. A time that has passed is not accepted; the Owner is
// offered "Publish now" instead.
export function ScheduleDialog({
  initial,
  problems,
  onClose,
  onSchedule,
  onPublishNow,
}: {
  initial: string;
  problems: Record<string, string[]> | null;
  onClose: () => void;
  onSchedule: (iso: string) => Promise<boolean>;
  onPublishNow: () => void;
}) {
  const [value, setValue] = useState(initial);
  const [error, setError] = useState<"needed" | "past" | null>(null);
  const [pending, setPending] = useState(false);

  const submit = async () => {
    const iso = nepalLocalToIso(value);
    if (!iso) return setError("needed");
    if (new Date(iso).getTime() <= Date.now()) return setError("past");
    setError(null);
    setPending(true);
    await onSchedule(iso);
    setPending(false);
  };

  return (
    <Modal titleId="schedule-title" onEscape={onClose}>
      <div>
        <h2 id="schedule-title" className="tp-subtitle">
          {m.scheduleTitle}
        </h2>
        <p className="tp-muted" style={{ marginTop: 8 }}>
          {m.scheduleLead}
        </p>
      </div>
      <div className="field">
        <label className="field__label" htmlFor="schedule-at">
          {m.scheduleField}
        </label>
        <input
          id="schedule-at"
          type="datetime-local"
          className="tp-select"
          value={value}
          data-autofocus
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "schedule-error" : undefined}
          onChange={(e) => {
            setValue(e.target.value);
            setError(null);
          }}
        />
      </div>
      <div id="schedule-error" aria-live="polite" className="tp-stack">
        {error === "needed" ? <Notice tone="error" title={m.scheduleNeeded} /> : null}
        {error === "past" ? (
          <Notice tone="warning" title={m.schedulePast}>
            <button type="button" className="tp-btn tp-btn--small" onClick={onPublishNow}>
              {m.schedulePastAction}
            </button>
          </Notice>
        ) : null}
        {problems ? <ProblemsPanel problems={problems} /> : null}
      </div>
      <div className="tp-actions">
        <button
          type="button"
          className="tp-btn"
          disabled={pending}
          aria-busy={pending || undefined}
          onClick={() => void submit()}
        >
          {pending ? m.scheduling : m.scheduleConfirm}
        </button>
        <button type="button" className="tp-btn tp-btn--secondary" onClick={onClose}>
          {m.cancel}
        </button>
      </div>
    </Modal>
  );
}

// FR-CNT-11, IR-05: says what will happen and names the item. Focus starts on the safe choice.
export function TrashDialog({
  name,
  onClose,
  onConfirm,
}: {
  name: string;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  const [pending, setPending] = useState(false);
  return (
    <Modal titleId="trash-title" onEscape={onClose}>
      <div>
        <h2 id="trash-title" className="tp-subtitle">
          {format(m.trashTitle, { name })}
        </h2>
        <p className="tp-muted" style={{ marginTop: 8 }}>
          {m.trashDetail}
        </p>
      </div>
      <div className="tp-actions">
        <button
          type="button"
          className="tp-btn tp-btn--secondary"
          data-autofocus
          disabled={pending}
          onClick={onClose}
        >
          {m.cancel}
        </button>
        <button
          type="button"
          className="tp-btn tp-btn--warning"
          disabled={pending}
          aria-busy={pending || undefined}
          onClick={async () => {
            setPending(true);
            await onConfirm();
            setPending(false);
          }}
        >
          {pending ? m.trashing : m.trashConfirm}
        </button>
      </div>
    </Modal>
  );
}

// FR-CNT-06, 07: the kept versions; restoring copies one into the working copy only.
export function VersionsDialog({
  itemId,
  revision,
  onClose,
  onRestored,
}: {
  itemId: string;
  revision: number;
  onClose: () => void;
  onRestored: (item: ContentItem) => void;
}) {
  const [versions, setVersions] = useState<ContentVersionRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    void adminRequest<{ versions: ContentVersionRow[] }>("GET", `/content/${itemId}/versions`).then(
      (r) => {
        if (!live) return;
        if (r.ok) setVersions(r.data.versions);
        else setFailed(true);
      },
    );
    return () => {
      live = false;
    };
  }, [itemId]);

  const restore = async (number: number) => {
    setBusy(true);
    const result = await adminRequest<ContentItem>(
      "POST",
      `/content/${itemId}/versions/${number}/restore`,
      { revision },
    );
    setBusy(false);
    if (result.ok) onRestored(result.data);
    else setFailed(true);
  };

  return (
    <Modal titleId="versions-title" onEscape={onClose} wide>
      <div>
        <h2 id="versions-title" className="tp-subtitle">
          {m.versionsTitle}
        </h2>
        <p className="tp-muted" style={{ marginTop: 8 }}>
          {m.versionsLead}
        </p>
      </div>
      {failed ? <Notice tone="error" problem={m.versionsFailed} /> : null}
      {versions === null && !failed ? <p className="tp-muted">{m.loading}</p> : null}
      {versions && versions.length === 0 ? <p className="tp-muted">{m.versionsNone}</p> : null}
      {versions && versions.length > 0 ? (
        <ul className="tp-list">
          {versions.map((v) => (
            <li key={v.number}>
              <span>
                {format(m.versionRow, {
                  n: String(v.number),
                  reason: m.versionReasons[v.reason] ?? v.reason,
                  time: formatDateTime(v.createdAt),
                })}
              </span>
              <button
                type="button"
                className="tp-btn tp-btn--secondary tp-btn--small"
                disabled={busy}
                onClick={() => void restore(v.number)}
              >
                {m.versionRestore}
                <span className="tp-visually-hidden">
                  {" "}
                  {format(m.versionRow, { n: String(v.number), reason: "", time: "" })}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="tp-actions">
        <button type="button" className="tp-btn tp-btn--secondary" data-autofocus onClick={onClose}>
          {m.close}
        </button>
      </div>
    </Modal>
  );
}

// FR-CNT-13: someone else saved first. Escape does nothing: the Owner must choose.
export function ConflictDialog({ onReload, onKeep }: { onReload: () => void; onKeep: () => void }) {
  return (
    <Modal titleId="conflict-title">
      <div>
        <h2 id="conflict-title" className="tp-subtitle">
          {m.conflictTitle}
        </h2>
        <p className="tp-muted" style={{ marginTop: 8 }}>
          {m.conflictDetail} {m.conflictYours}
        </p>
      </div>
      <div className="tp-actions">
        <button
          type="button"
          className="tp-btn tp-btn--secondary"
          data-autofocus
          onClick={onReload}
        >
          {m.conflictReload}
        </button>
        <button type="button" className="tp-btn" onClick={onKeep}>
          {m.conflictKeep}
        </button>
      </div>
    </Modal>
  );
}
