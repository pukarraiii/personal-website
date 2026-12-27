import nodemailer, { type Transporter } from "nodemailer";
import type { Mailer, MailMessage } from "./mailer.js";

export class SmtpMailer implements Mailer {
  private readonly transport: Transporter;

  constructor(
    host: string,
    port: number,
    private readonly from: string,
  ) {
    // Dev: Mailpit on 1025 without TLS. Production will use the provider's own integration.
    this.transport = nodemailer.createTransport({
      host,
      port,
      secure: false,
      ignoreTLS: port === 1025,
    });
  }

  async send(message: MailMessage): Promise<void> {
    await this.transport.sendMail({
      from: this.from,
      to: message.to,
      subject: message.subject,
      text: message.text,
    });
  }
}
