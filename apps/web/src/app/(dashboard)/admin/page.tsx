import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminFrame } from "../../../components/admin/admin-frame";
import { RetryButton } from "../../../components/auth/retry-button";
import { Notice } from "../../../components/forms/notice";
import { getAccount } from "../../../lib/api/account";
import { format, messages } from "../../../lib/i18n/messages";

export const metadata: Metadata = { title: messages.dashboard.title };
export const dynamic = "force-dynamic";

// Every /admin route checks the session on the server before drawing anything (FR-ACC-02).
export default async function AdminHomePage() {
  const account = await getAccount();
  if (account.status === "signed_out") redirect("/sign-in");
  if (account.status === "second_factor_required") redirect("/setup-authenticator");
  if (account.status === "unavailable") {
    return (
      <AdminFrame name="" title={messages.dashboard.title}>
        <div className="tp-stack">
          <Notice tone="error" problem={messages.problems.network} />
          <RetryButton />
        </div>
      </AdminFrame>
    );
  }

  return (
    <AdminFrame name={account.user.name} title={messages.dashboard.title}>
      <p className="tp-muted" style={{ marginBottom: 20 }}>
        {format(messages.dashboard.signedInAs, { name: account.user.name })}
      </p>
      <Notice title={messages.dashboard.placeholder} />
    </AdminFrame>
  );
}
