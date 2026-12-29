import { AuthShell } from "../../../components/auth/auth-shell";
import { ForgotForm } from "../../../components/auth/forgot-form";
import { messages } from "../../../lib/i18n/messages";

export default function ForgotPasswordPage() {
  return (
    <AuthShell title={messages.forgot.title} lead={messages.forgot.lead}>
      <ForgotForm />
    </AuthShell>
  );
}
