"use client";

import type { TaxonomyKind } from "@app/shared";
import { useEffect, useState, type FormEvent } from "react";
import { adminRequest } from "../../../lib/api/admin-client";
import { format, messages } from "../../../lib/i18n/messages";
import type { TaxonomyRow, UsageRow } from "../../../lib/taxonomy";
import { Notice } from "../../forms/notice";
import { SelectField } from "../../forms/select-field";
import { TextField } from "../../forms/text-field";
import { Modal } from "../modal";

const m = messages.content.taxonomy;

type Action = { kind: "rename" | "merge" | "delete"; row: TaxonomyRow } | null;

/** One list (categories or tags) with add, rename, merge and delete (FR-PRM-02, 03, 08). */
function Section({
  kind,
  heading,
  initial,
}: {
  kind: TaxonomyKind;
  heading: string;
  initial: TaxonomyRow[];
}) {
  const [rows, setRows] = useState(initial);
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [action, setAction] = useState<Action>(null);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const reload = async () => {
    const result = await adminRequest<{ items: TaxonomyRow[] }>("GET", `/taxonomy/${kind}`);
    if (result.ok) setRows(result.data.items);
  };

  const add = async (event: FormEvent) => {
    event.preventDefault();
    const clean = name.trim();
    if (!clean || [...clean].length > 50) return setNameError(m.errName);
    setAdding(true);
    const result = await adminRequest<TaxonomyRow>("POST", `/taxonomy/${kind}`, { name: clean });
    setAdding(false);
    if (result.ok) {
      setName("");
      setNameError(null);
      setNotice({ tone: "success", text: m.done });
      await reload();
    } else setNameError(result.code === "name_taken" ? m.taken : m.errName);
  };

  const finish = async (ok: boolean) => {
    setAction(null);
    setNotice(ok ? { tone: "success", text: m.done } : { tone: "error", text: m.failed.title });
    await reload();
  };

  return (
    <section className="tp-section" aria-labelledby={`${kind}-title`}>
      <h2 id={`${kind}-title`}>{heading}</h2>
      <form className="tp-media-row" onSubmit={add} noValidate>
        <TextField
          label={m.addLabel}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setNameError(null);
          }}
          error={nameError ?? undefined}
          autoComplete="off"
        />
        <button type="submit" className="tp-btn" disabled={adding} aria-busy={adding || undefined}>
          {adding ? m.adding : m.addButton}
          <span className="tp-visually-hidden"> {heading}</span>
        </button>
      </form>
      <div aria-live="polite">
        {notice ? <Notice tone={notice.tone} title={notice.text} /> : null}
      </div>
      {rows.length === 0 ? (
        <p className="tp-muted">{m.none}</p>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table className="tp-table">
            <caption className="tp-visually-hidden">{heading}</caption>
            <thead>
              <tr>
                <th scope="col">{m.colName}</th>
                <th scope="col">{m.colProjects}</th>
                <th scope="col">{m.colActions}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <th scope="row">{row.name}</th>
                  <td>{row.projects}</td>
                  <td>
                    <div className="tp-media-row">
                      {(["rename", "merge", "delete"] as const).map((k) => (
                        <button
                          key={k}
                          type="button"
                          className="tp-btn tp-btn--secondary tp-btn--small"
                          disabled={k === "merge" && rows.length < 2}
                          onClick={() => setAction({ kind: k, row })}
                        >
                          {m[k]}
                          <span className="tp-visually-hidden"> {row.name}</span>
                        </button>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {action?.kind === "rename" ? (
        <RenameDialog
          kind={kind}
          row={action.row}
          onClose={() => setAction(null)}
          onDone={finish}
        />
      ) : null}
      {action?.kind === "merge" ? (
        <MergeDialog
          kind={kind}
          row={action.row}
          others={rows.filter((r) => r.id !== action.row.id)}
          onClose={() => setAction(null)}
          onDone={finish}
        />
      ) : null}
      {action?.kind === "delete" ? (
        <DeleteDialog
          kind={kind}
          row={action.row}
          others={rows.filter((r) => r.id !== action.row.id)}
          onClose={() => setAction(null)}
          onDone={finish}
        />
      ) : null}
    </section>
  );
}

interface DialogProps {
  kind: TaxonomyKind;
  row: TaxonomyRow;
  onClose: () => void;
  onDone: (ok: boolean) => Promise<void>;
}

function RenameDialog({ kind, row, onClose, onDone }: DialogProps) {
  const [value, setValue] = useState(row.name);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const submit = async () => {
    const clean = value.trim();
    if (!clean || [...clean].length > 50) return setError(m.errName);
    setPending(true);
    const result = await adminRequest("PATCH", `/taxonomy/${kind}/${row.id}`, { name: clean });
    setPending(false);
    if (result.ok) return onDone(true);
    if (result.code === "name_taken") return setError(m.taken);
    return onDone(false);
  };
  return (
    <Modal titleId="rename-title" onEscape={onClose}>
      <h2 id="rename-title" className="tp-subtitle">
        {format(m.renameTitle, { name: row.name })}
      </h2>
      <TextField
        label={m.renameField}
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          setError(null);
        }}
        error={error ?? undefined}
        data-autofocus
        autoComplete="off"
      />
      <div className="tp-actions">
        <button type="button" className="tp-btn" disabled={pending} onClick={() => void submit()}>
          {pending ? m.working : m.renameConfirm}
        </button>
        <button type="button" className="tp-btn tp-btn--secondary" onClick={onClose}>
          {m.cancel}
        </button>
      </div>
    </Modal>
  );
}

function MergeDialog({
  kind,
  row,
  others,
  onClose,
  onDone,
}: DialogProps & { others: TaxonomyRow[] }) {
  const [into, setInto] = useState(others[0]?.id ?? "");
  const [pending, setPending] = useState(false);
  return (
    <Modal titleId="merge-title" onEscape={onClose}>
      <div>
        <h2 id="merge-title" className="tp-subtitle">
          {format(m.mergeTitle, { name: row.name })}
        </h2>
        <p className="tp-muted" style={{ marginTop: 8 }}>
          {format(m.mergeLead, { name: row.name })}
        </p>
      </div>
      <SelectField
        label={m.mergeField}
        value={into}
        onChange={(e) => setInto(e.target.value)}
        options={others.map((o) => ({ value: o.id, label: o.name }))}
        data-autofocus
      />
      <div className="tp-actions">
        <button
          type="button"
          className="tp-btn"
          disabled={pending || !into}
          onClick={async () => {
            setPending(true);
            const result = await adminRequest("POST", `/taxonomy/${kind}/${row.id}/merge`, {
              intoId: into,
            });
            setPending(false);
            await onDone(result.ok);
          }}
        >
          {pending ? m.working : m.mergeConfirm}
        </button>
        <button type="button" className="tp-btn tp-btn--secondary" onClick={onClose}>
          {m.cancel}
        </button>
      </div>
    </Modal>
  );
}

// FR-PRM-08: deleting something projects use needs a replacement, or a clear yes to take it off them.
function DeleteDialog({
  kind,
  row,
  others,
  onClose,
  onDone,
}: DialogProps & { others: TaxonomyRow[] }) {
  const [usage, setUsage] = useState<UsageRow[] | null>(null);
  const [replacement, setReplacement] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [pending, setPending] = useState(false);
  useEffect(() => {
    let live = true;
    void adminRequest<{ projects: UsageRow[] }>("GET", `/taxonomy/${kind}/${row.id}/usage`).then(
      (r) => {
        if (live) setUsage(r.ok ? r.data.projects : []);
      },
    );
    return () => {
      live = false;
    };
  }, [kind, row.id]);
  const used = usage?.length ?? 0;
  const ready = usage !== null && (used === 0 || replacement !== "" || confirmed);

  return (
    <Modal titleId="delete-taxonomy-title" onEscape={onClose}>
      <h2 id="delete-taxonomy-title" className="tp-subtitle">
        {format(m.deleteTitle, { name: row.name })}
      </h2>
      {usage === null ? <p className="tp-muted">{messages.content.loading}</p> : null}
      {usage && used === 0 ? <p className="tp-muted">{m.deleteUnused}</p> : null}
      {usage && used > 0 ? (
        <div className="tp-stack">
          <p className="tp-muted">{m.deleteUsed}</p>
          <ul className="tp-list">
            {usage.map((p) => (
              <li key={p.id}>{p.title}</li>
            ))}
          </ul>
          <SelectField
            label={m.deleteReplace}
            value={replacement}
            onChange={(e) => {
              setReplacement(e.target.value);
              if (e.target.value) setConfirmed(false);
            }}
            options={[
              { value: "", label: m.deleteNoReplace },
              ...others.map((o) => ({ value: o.id, label: o.name })),
            ]}
          />
          {replacement === "" ? (
            <label className="check" style={{ minHeight: 44, alignItems: "center" }}>
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              <span>{m.deleteRemoveConfirm}</span>
            </label>
          ) : null}
        </div>
      ) : null}
      <div className="tp-actions">
        <button type="button" className="tp-btn tp-btn--secondary" data-autofocus onClick={onClose}>
          {m.cancel}
        </button>
        <button
          type="button"
          className="tp-btn tp-btn--warning"
          disabled={pending || !ready}
          onClick={async () => {
            setPending(true);
            const body =
              used === 0
                ? {}
                : replacement
                  ? { replacementId: replacement }
                  : { confirmRemoval: true };
            const result = await adminRequest("POST", `/taxonomy/${kind}/${row.id}/delete`, body);
            setPending(false);
            await onDone(result.ok);
          }}
        >
          {pending ? m.working : m.deleteConfirm}
        </button>
      </div>
    </Modal>
  );
}

export function TaxonomyManager({
  categories,
  tags,
}: {
  categories: TaxonomyRow[];
  tags: TaxonomyRow[];
}) {
  return (
    <div className="tp-stack">
      <p className="tp-muted" style={{ marginTop: -16 }}>
        {m.lead}
      </p>
      <Section kind="categories" heading={m.categories} initial={categories} />
      <Section kind="tags" heading={m.tags} initial={tags} />
    </div>
  );
}
