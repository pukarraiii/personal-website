// IR-07: e-mail sits behind our own interface so the provider (Mailpit in dev, Resend in
// production) can change without touching the modules that send mail.
export interface MailMessage {
  to: string;
  subject: string;
  /** Plain text only (NTF: readable without images, minimum personal data). */
  text: string;
}

export interface Mailer {
  send(message: MailMessage): Promise<void>;
}

/** Used when no mail server is configured: sending fails loudly instead of pretending. */
export class UnconfiguredMailer implements Mailer {
  async send(): Promise<void> {
    throw new Error("Mail is not configured (set SMTP_HOST and MAIL_FROM).");
  }
}

/** Test double: keeps what would have been sent. */
export class MemoryMailer implements Mailer {
  readonly sent: MailMessage[] = [];
  async send(message: MailMessage): Promise<void> {
    this.sent.push(message);
  }
}
