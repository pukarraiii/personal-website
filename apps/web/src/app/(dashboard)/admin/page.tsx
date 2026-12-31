import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminFrame } from "../../../components/admin/admin-frame";
import { OverviewView } from "../../../components/admin/overview-view";
import { RetryButton } from "../../../components/auth/retry-button";
import { Notice } from "../../../components/forms/notice";
import { adminGet, getAccount, type OverviewData } from "../../../lib/api/account";
import { format, messages } from "../../../lib/i18n/messages";

export const metadata: Metadata = { title: messages.nav.overview };
export const dynamic = "force-dynamic";

// Every /admin route checks the session on the server before drawing anything (FR-ACC-02).
export default async function AdminHomePage() {
  const account = await getAccount();
  if (account.status === "signed_out") redirect("/sign-in");
  if (account.status === "second_factor_required") redirect("/setup-authenticator");
  if (account.status === "unavailable") {
    return (
      <AdminFrame account={null} title={messages.nav.overview}>
        <div className="tp-stack">
          <Notice tone="error" problem={messages.problems.network} />
          <RetryButton />
        </div>
      </AdminFrame>
    );
  }

  const overview = await adminGet<OverviewData>("/overview");
  if (overview.status === "signed_out") redirect("/sign-in");

  return (
    <AdminFrame account={account} title={messages.nav.overview}>
      <p className="tp-muted" style={{ marginBottom: 8 }}>
        {format(messages.dashboard.signedInAs, { name: account.user.name })}
      </p>
      {overview.status === "ok" ? (
        <OverviewView data={overview.data} />
      ) : (
        <div className="tp-stack" style={{ marginTop: 20 }}>
          <Notice tone="error" problem={messages.overview.unavailable} />
          <RetryButton />
        </div>
      )}
    </AdminFrame>
  );
}
