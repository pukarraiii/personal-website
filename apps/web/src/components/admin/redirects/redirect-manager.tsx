"use client";

import { redirectInputSchema } from "@app/shared";
import { useState, type FormEvent } from "react";
import { adminRequest } from "../../../lib/api/admin-client";
import { format, messages } from "../../../lib/i18n/messages";
import type { RedirectRow } from "../../../lib/redirects";
import { Notice } from "../../forms/notice";
import { TextField } from "../../forms/text-field";
import { Modal } from "../modal";

const t = messages.content.redirects;

// FR-SEO-04, BR-06: the Owner's view of redirects. The API refuses loops, clashes with live pages
// and addresses the site needs; this shows its reason next to the field it is about.
export function RedirectManager({ initial }: { initial: RedirectRow[] }) {
  const [rows, setRows] = useState(initial);
  const [form, setForm] = useState({ from: "", to: "" });
  const [errors, setErrors] = useState<{ from?: string; to?: string }>({});
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<RedirectRow | null>(null);

  const reload = async () => {
    const r = await adminRequest<{ items: RedirectRow[] }>("GET", "/content/redirects");
    if (r.ok) setRows(r.data.items);
  };

  const add = async (event: FormEvent) => {
    event.preventDefault();
    setNotice(null);
    setFailed(false);
    const parsed = redirectInputSchema.safeParse(form);
    if (!parsed.success) {
      const next: typeof errors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] === "to" ? "to" : "from";
        next[key] = t.errPath;
      }
      return setErrors(next);
    }
    setErrors({});
    setAdding(true);
    const result = await adminRequest("POST", "/content/redirects", parsed.data);
    setAdding(false);
    if (!result.ok) {
      const field = result.fieldErrors
        ? (Object.keys(result.fieldErrors)[0] as "from" | "to")
        : null;
      const code = field ? result.fieldErrors?.[field]?.[0] : result.code;
      const text = code ? t.errors[code] : undefined;
      if (text && field) return setErrors({ [field]: text });
      if (text) return setErrors({ from: text });
      return setFailed(true);
    }
    setForm({ from: "", to: "" });
    setNotice({ tone: "success", text: t.added });
    await reload();
  };

  const remove = async (row: RedirectRow) => {
    setRemoving(null);
    setNotice(null);
    setFailed(false);
    const result = await adminRequest("DELETE", `/content/redirects/${row.id}`);
    if (!result.ok) return setFailed(true);
    setNotice({ tone: "success", text: t.removed });
    await reload();
  };

  return (
    <div className="tp-stack">
      <p className="tp-muted" style={{ marginTop: -16 }}>
        {t.lead}
      </p>
      <div aria-live="polite" className="tp-stack">
        {notice ? <Notice tone={notice.tone} title={notice.text} /> : null}
        {failed ? <Notice tone="error" problem={t.failed} /> : null}
      </div>

      <form className="tp-stack" onSubmit={add} noValidate aria-labelledby="redirect-add">
        <h2 id="redirect-add" className="tp-subtitle">
          {t.addHeading}
        </h2>
        <TextField
          label={t.from}
          hint={t.fromHint}
          value={form.from}
          maxLength={300}
          onChange={(e) => setForm({ ...form, from: e.target.value })}
          error={errors.from}
          autoComplete="off"
        />
        <TextField
          label={t.to}
          hint={t.toHint}
          value={form.to}
          maxLength={300}
          onChange={(e) => setForm({ ...form, to: e.target.value })}
          error={errors.to}
          autoComplete="off"
        />
        <div>
          <button
            type="submit"
            className="tp-btn"
            disabled={adding}
            aria-busy={adding || undefined}
          >
            {adding ? t.adding : t.add}
          </button>
        </div>
      </form>

      {rows.length === 0 ? (
        <p className="tp-muted">{t.empty}</p>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table className="tp-table">
            <caption className="tp-visually-hidden">{t.title}</caption>
            <thead>
              <tr>
                <th scope="col">{t.colFrom}</th>
                <th scope="col">{t.colTo}</th>
                <th scope="col">{t.colActions}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <th scope="row">{row.from}</th>
                  <td>{row.to}</td>
                  <td>
                    <button
                      type="button"
                      className="tp-btn tp-btn--secondary tp-btn--small"
                      onClick={() => setRemoving(row)}
                    >
                      {t.remove}
                      <span className="tp-visually-hidden"> {row.from}</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {removing ? (
        <Modal titleId="remove-redirect-title" onEscape={() => setRemoving(null)}>
          <h2 id="remove-redirect-title" className="tp-subtitle">
            {format(t.removeTitle, { name: removing.from })}
          </h2>
          <p className="tp-muted">{t.removeDetail}</p>
          <div className="tp-media-row">
            <button
              type="button"
              className="tp-btn"
              data-autofocus
              onClick={() => void remove(removing)}
            >
              {t.removeConfirm}
            </button>
            <button
              type="button"
              className="tp-btn tp-btn--secondary"
              onClick={() => setRemoving(null)}
            >
              {t.cancel}
            </button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
