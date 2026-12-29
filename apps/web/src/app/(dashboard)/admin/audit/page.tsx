import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminFrame } from "../../../../components/admin/admin-frame";
import { RetryButton } from "../../../../components/auth/retry-button";
import { Notice } from "../../../../components/forms/notice";
import { adminGet, getAccount, type AuditRow } from "../../../../lib/api/account";
import { endOfDayIso, formatDateTime, startOfDayIso } from "../../../../lib/format-date";
import { messages } from "../../../../lib/i18n/messages";

export const metadata: Metadata = { title: messages.audit.title };
export const dynamic = "force-dynamic";

const m = messages.audit;
const PAGE = 25;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ACTION = /^[a-z0-9_.]{1,64}$/;

type Search = { action?: string; outcome?: string; from?: string; to?: string; before?: string };

// FR-AUD-05: view and filter the log. Read-only: there is nothing here that edits or removes entries.
export default async function AuditPage({ searchParams }: { searchParams: Promise<Search> }) {
  const account = await getAccount();
  if (account.status === "signed_out") redirect("/sign-in");
  if (account.status === "second_factor_required") redirect("/setup-authenticator");
  if (account.status === "unavailable") {
    return (
      <AdminFrame name="" title={m.title} wide>
        <div className="tp-stack">
          <Notice tone="error" problem={messages.problems.network} />
          <RetryButton />
        </div>
      </AdminFrame>
    );
  }

  const search = await searchParams;
  const action = search.action && ACTION.test(search.action) ? search.action : "";
  const outcome =
    search.outcome === "success" || search.outcome === "failure" ? search.outcome : "";
  const from = search.from && DAY.test(search.from) ? search.from : "";
  const to = search.to && DAY.test(search.to) ? search.to : "";
  const before = search.before && !Number.isNaN(Date.parse(search.before)) ? search.before : "";

  const query = new URLSearchParams({ limit: String(PAGE + 1) });
  if (action) query.set("action", action);
  if (outcome) query.set("outcome", outcome);
  if (from) query.set("from", startOfDayIso(from));
  if (to) query.set("to", endOfDayIso(to));
  if (before) query.set("before", new Date(before).toISOString());

  const result = await adminGet<{ entries: AuditRow[] }>(`/audit?${query.toString()}`);
  if (result.status === "signed_out") redirect("/sign-in");

  const all = result.status === "ok" ? result.data.entries : [];
  const entries = all.slice(0, PAGE);
  const last = entries[entries.length - 1];
  const hasMore = all.length > PAGE && !!last;

  const olderParams = new URLSearchParams();
  if (action) olderParams.set("action", action);
  if (outcome) olderParams.set("outcome", outcome);
  if (from) olderParams.set("from", from);
  if (to) olderParams.set("to", to);
  if (last) olderParams.set("before", last.createdAt);

  const actionLabel = (code: string) => m.actions[code] ?? code;

  return (
    <AdminFrame name={account.user.name} title={m.title} wide>
      <p className="tp-muted" style={{ marginTop: -16, marginBottom: 24 }}>
        {m.lead}
      </p>

      <form method="get" className="tp-filters">
        <div className="field">
          <label className="field__label" htmlFor="f-action">
            {m.action}
          </label>
          <select id="f-action" name="action" className="tp-select" defaultValue={action}>
            <option value="">{m.allActions}</option>
            {Object.entries(m.actions).map(([code, label]) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="field__label" htmlFor="f-outcome">
            {m.outcome}
          </label>
          <select id="f-outcome" name="outcome" className="tp-select" defaultValue={outcome}>
            <option value="">{m.anyOutcome}</option>
            <option value="success">{m.succeeded}</option>
            <option value="failure">{m.failed}</option>
          </select>
        </div>
        <div className="field">
          <label className="field__label" htmlFor="f-from">
            {m.from}
          </label>
          <input id="f-from" name="from" type="date" className="tp-select" defaultValue={from} />
        </div>
        <div className="field">
          <label className="field__label" htmlFor="f-to">
            {m.to}
          </label>
          <input id="f-to" name="to" type="date" className="tp-select" defaultValue={to} />
        </div>
        <div className="tp-actions" style={{ gap: 8 }}>
          <button type="submit" className="tp-btn">
            {m.apply}
          </button>
        </div>
      </form>
      {action || outcome || from || to ? (
        <p style={{ marginBottom: 16 }}>
          <Link href="/admin/audit" className="tp-textbtn">
            {m.clear}
          </Link>
        </p>
      ) : null}

      {result.status === "forbidden" ? (
        <Notice tone="error" title={m.forbidden.title} />
      ) : result.status !== "ok" ? (
        <div className="tp-stack">
          <Notice tone="error" problem={messages.problems.network} />
          <RetryButton />
        </div>
      ) : entries.length === 0 ? (
        <p className="tp-muted">{m.empty}</p>
      ) : (
        <>
          <table className="tp-table">
            <thead>
              <tr>
                <th scope="col">{m.when}</th>
                <th scope="col">{m.action}</th>
                <th scope="col">{m.outcome}</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.id}>
                  <th scope="row">{formatDateTime(entry.createdAt)}</th>
                  <td data-label={m.action}>{actionLabel(entry.action)}</td>
                  <td data-label={m.outcome}>
                    {entry.outcome === "success" ? m.succeeded : m.failed}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {hasMore ? (
            <p style={{ marginTop: 16 }}>
              <Link href={`/admin/audit?${olderParams.toString()}`} className="tp-textbtn">
                {m.older}
              </Link>
            </p>
          ) : null}
        </>
      )}
    </AdminFrame>
  );
}
