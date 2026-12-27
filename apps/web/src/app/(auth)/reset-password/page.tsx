import Link from "next/link";
import { AuthShell } from "../../../components/auth/auth-shell";
import { ResetForm } from "../../../components/auth/reset-form";
import { Notice } from "../../../components/forms/notice";
import { messages } from "../../../lib/i18n/messages";

export const dynamic = "force-dynamic";

// The API checks the link first and sends the browser here with ?token=… (good) or ?error=… (not).
export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  const { token, error } = await searchParams;
  if (!token || error) {
    return (
      <AuthShell title={messages.reset.title}>
        <div className="tp-stack">
          <Notice tone="error" problem={messages.problems.resetLinkInvalid} />
          <div className="tp-aside">
            <Link href="/forgot-password" className="tp-textbtn">
              {messages.reset.requestAnother}
            </Link>
          </div>
        </div>
      </AuthShell>
    );
  }
  return (
    <AuthShell title={messages.reset.title} lead={messages.reset.lead}>
      <ResetForm token={token} />
    </AuthShell>
  );
}
