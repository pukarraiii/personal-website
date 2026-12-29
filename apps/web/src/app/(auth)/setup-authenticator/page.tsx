import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell } from "../../../components/auth/auth-shell";
import { SetupForm } from "../../../components/auth/setup-form";
import { getAccount } from "../../../lib/api/account";
import { messages } from "../../../lib/i18n/messages";

export const metadata: Metadata = { title: messages.setup.title };
export const dynamic = "force-dynamic";

export default async function SetupAuthenticatorPage() {
  const account = await getAccount();
  if (account.status === "signed_out") redirect("/sign-in");
  if (account.status === "ok") redirect("/admin");

  return (
    <AuthShell title={messages.setup.title} lead={messages.setup.lead} footer={false}>
      <SetupForm />
    </AuthShell>
  );
}
