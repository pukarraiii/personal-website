import type { MailMessage } from "../../integrations/mailer/mailer.js";

// Plain-text security e-mails. They carry no more personal data than the address they go to.

export function resetLinkEmail(to: string, url: string, minutes: number): MailMessage {
  return {
    to,
    subject: "Reset your password",
    text: [
      "Someone asked to reset the password for the Tarakhuk Pukar dashboard.",
      "",
      `Open this link to choose a new password. It works once and expires in ${minutes} minutes:`,
      url,
      "",
      "You will still need your authenticator code to sign in.",
      "If you did not ask for this, ignore this e-mail. Your password has not changed.",
    ].join("\n"),
  };
}

export function passwordChangedEmail(to: string): MailMessage {
  return {
    to,
    subject: "Your password was changed",
    text: [
      "The password for the Tarakhuk Pukar dashboard was just changed, and all other sessions were signed out.",
      "",
      "If this was not you, reset your password again and check the audit log in the dashboard.",
    ].join("\n"),
  };
}
