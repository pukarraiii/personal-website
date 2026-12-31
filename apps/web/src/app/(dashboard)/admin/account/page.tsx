import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminFrame } from "../../../../components/admin/admin-frame";
import { AuthenticatorPanel } from "../../../../components/admin/authenticator-panel";
import { ChangePasswordForm } from "../../../../components/admin/change-password-form";
import { RecoveryCodesPanel } from "../../../../components/admin/recovery-codes-panel";
import { RetryButton } from "../../../../components/auth/retry-button";
import { SessionsPanel } from "../../../../components/admin/sessions-panel";
import { Notice } from "../../../../components/forms/notice";
import { adminGet, getAccount, type SessionRow } from "../../../../lib/api/account";
import { formatDateTime } from "../../../../lib/format-date";
import { messages } from "../../../../lib/i18n/messages";

export const metadata: Metadata = { title: messages.account.title };
export const dynamic = "force-dynamic";

const m = messages.account;

// Account Settings (design: AccountSettings). The session is checked on the server first (FR-ACC-02).
export default async function AccountPage() {
  const account = await getAccount();
  if (account.status === "signed_out") redirect("/sign-in");
  if (account.status === "second_factor_required") redirect("/setup-authenticator");
  if (account.status === "unavailable") {
    return (
      <AdminFrame account={null} title={m.title}>
        <div className="tp-stack">
          <Notice tone="error" problem={messages.problems.network} />
          <RetryButton />
        </div>
      </AdminFrame>
    );
  }

  const sessions = await adminGet<{ sessions: SessionRow[] }>("/account/sessions");
  if (sessions.status === "signed_out") redirect("/sign-in");
  const rows = sessions.status === "ok" ? sessions.data.sessions : [];
  const current = rows.find((s) => s.current);

  return (
    <AdminFrame account={account} title={m.title}>
      <section className="tp-section" aria-labelledby="pw-title">
        <h2 id="pw-title">{m.changePassword.title}</h2>
        <p className="tp-lead-left">{m.changePassword.lead}</p>
        <ChangePasswordForm />
      </section>

      <section className="tp-section" aria-labelledby="details-title">
        <h2 id="details-title">{m.details.title}</h2>
        <div className="tp-details__row">
          <div className="tp-details__key">{m.details.email}</div>
          <div>{account.user.email}</div>
        </div>
        {current ? (
          <div className="tp-details__row">
            <div className="tp-details__key">{m.details.lastSignIn}</div>
            <div>{formatDateTime(current.createdAt)}</div>
          </div>
        ) : null}
      </section>

      <section className="tp-section" aria-labelledby="sessions-title">
        <h2 id="sessions-title">{m.sessions.title}</h2>
        <p className="tp-lead-left">{m.sessions.lead}</p>
        {sessions.status === "ok" ? (
          <SessionsPanel sessions={rows} />
        ) : (
          <Notice tone="error" problem={messages.problems.network} />
        )}
      </section>

      <section className="tp-section" aria-labelledby="codes-title">
        <h2 id="codes-title">{m.codes.title}</h2>
        <p className="tp-lead-left">{m.codes.lead}</p>
        <RecoveryCodesPanel />
      </section>

      <section className="tp-section" aria-labelledby="app-title">
        <h2 id="app-title">{m.authenticator.title}</h2>
        <p className="tp-lead-left">{m.authenticator.lead}</p>
        <AuthenticatorPanel />
      </section>
    </AdminFrame>
  );
}
