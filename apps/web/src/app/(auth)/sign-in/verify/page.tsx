import type { Metadata } from "next";
import { AuthShell } from "../../../../components/auth/auth-shell";
import { VerifyForm } from "../../../../components/auth/verify-form";
import { messages } from "../../../../lib/i18n/messages";

export const metadata: Metadata = { title: messages.verify.title };

export default function VerifyPage() {
  return (
    <AuthShell title={messages.verify.title} lead={messages.verify.lead} footer={false}>
      <VerifyForm />
    </AuthShell>
  );
}
