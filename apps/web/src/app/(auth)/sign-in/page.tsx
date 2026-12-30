import { redirect } from "next/navigation";
import { AuthShell } from "../../../components/auth/auth-shell";
import { SignInForm } from "../../../components/auth/sign-in-form";
import { Notice } from "../../../components/forms/notice";
import { getAccount } from "../../../lib/api/account";
import { messages } from "../../../lib/i18n/messages";
import { safeNext } from "../../../lib/safe-next";

export const dynamic = "force-dynamic";

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string; next?: string }>;
}) {
  // Someone already signed in goes on to the dashboard; the dashboard sends them to set-up if needed.
  const account = await getAccount();
  if (account.status === "ok" || account.status === "second_factor_required") redirect("/admin");

  const { reason, next } = await searchParams;
  return (
    <AuthShell
      title={messages.signIn.title}
      lead={messages.signIn.lead}
      notices={
        reason === "signed-out" ? (
          <Notice problem={messages.problems.signedOut} />
        ) : reason === "password-changed" ? (
          <Notice tone="success" problem={messages.problems.passwordChanged} />
        ) : reason === "expired" ? (
          <Notice problem={messages.session.expiredNotice} />
        ) : reason === "reauth" ? (
          <Notice problem={messages.reauth.notice} />
        ) : undefined
      }
    >
      <SignInForm next={safeNext(next)} />
    </AuthShell>
  );
}
