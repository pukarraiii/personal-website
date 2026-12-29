import type { Metadata } from "next";
import { AuthShell } from "../../../../components/auth/auth-shell";
import { VerifyForm } from "../../../../components/auth/verify-form";
import { messages } from "../../../../lib/i18n/messages";
import { safeNext } from "../../../../lib/safe-next";

export const metadata: Metadata = { title: messages.verify.title };

export default async function VerifyPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  return (
    <AuthShell title={messages.verify.title} lead={messages.verify.lead} footer={false}>
      <VerifyForm next={safeNext(next)} />
    </AuthShell>
  );
}
