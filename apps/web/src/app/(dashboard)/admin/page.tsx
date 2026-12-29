import { redirect } from "next/navigation";
import { AuthShell } from "../../../components/auth/auth-shell";
import { RetryButton } from "../../../components/auth/retry-button";
import { SignOutButton } from "../../../components/auth/sign-out-button";
import { Notice } from "../../../components/forms/notice";
import { getAccount } from "../../../lib/api/account";
import { format, messages } from "../../../lib/i18n/messages";

export const dynamic = "force-dynamic";

// Every /admin route checks the session on the server before drawing anything (FR-ACC-02).
export default async function AdminHomePage() {
  const account = await getAccount();
  if (account.status === "signed_out") redirect("/sign-in");
  if (account.status === "second_factor_required") redirect("/setup-authenticator");
  if (account.status === "unavailable") {
    return (
      <AuthShell title={messages.dashboard.title}>
        <div className="tp-stack">
          <Notice tone="error" problem={messages.problems.network} />
          <RetryButton />
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title={messages.dashboard.title}
      lead={format(messages.dashboard.signedInAs, { name: account.user.name })}
    >
      <Notice title={messages.dashboard.placeholder} />
      <SignOutButton />
    </AuthShell>
  );
}
