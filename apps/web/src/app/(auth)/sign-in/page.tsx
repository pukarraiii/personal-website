import { redirect } from "next/navigation";
import { AuthShell } from "../../../components/auth/auth-shell";
import { SignInForm } from "../../../components/auth/sign-in-form";
import { getAccount } from "../../../lib/api/account";
import { messages } from "../../../lib/i18n/messages";

export const dynamic = "force-dynamic";

export default async function SignInPage() {
  // Someone already signed in goes on to the dashboard; the dashboard sends them to set-up if needed.
  const account = await getAccount();
  if (account.status === "ok" || account.status === "second_factor_required") redirect("/admin");

  return (
    <AuthShell title={messages.signIn.title} lead={messages.signIn.lead}>
      <SignInForm />
      <p className="auth__wait">{messages.signIn.forgotUnavailable}</p>
    </AuthShell>
  );
}
