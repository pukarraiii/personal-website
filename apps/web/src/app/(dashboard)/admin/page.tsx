import { redirect } from "next/navigation";
import { AuthShell } from "../../../components/auth/auth-shell";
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
        <Notice tone="error">{messages.common.networkError}</Notice>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title={messages.dashboard.title}
      lead={format(messages.dashboard.signedInAs, { name: account.user.name })}
    >
      <Notice>{messages.dashboard.placeholder}</Notice>
      <SignOutButton />
    </AuthShell>
  );
}
