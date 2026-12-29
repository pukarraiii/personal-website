import { DEFAULT_SITE_TIME_ZONE } from "@app/shared";
import type { MailMessage } from "../../integrations/mailer/mailer.js";

function when(at: Date): string {
  const text = new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: DEFAULT_SITE_TIME_ZONE,
  }).format(at);
  return `${text} (${DEFAULT_SITE_TIME_ZONE})`;
}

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

/** FR-AUT-16: sent when repeated failed sign-ins lock the account. */
export function accountLockedEmail(to: string, minutes: number): MailMessage {
  return {
    to,
    subject: "Sign-in was locked",
    text: [
      "There were too many failed sign-in attempts for the Tarakhuk Pukar dashboard.",
      "",
      `Sign-in is locked for ${minutes} minutes. Your password has not changed.`,
      "",
      "If this was not you, reset your password after the lock ends and check the audit log in the dashboard.",
    ].join("\n"),
  };
}

/** FR-AUT-16: a change to the second factor. */
export function factorChangedEmail(
  to: string,
  change: "enabled" | "disabled" | "codes_replaced",
  at: Date,
): MailMessage {
  const what = {
    enabled: "The authenticator app was turned on",
    disabled: "The authenticator app was turned off",
    codes_replaced: "The recovery codes were replaced",
  }[change];
  return {
    to,
    subject: "Your sign-in security changed",
    text: [
      `${what} for the Tarakhuk Pukar dashboard on ${when(at)}.`,
      "",
      "If this was not you, reset your password now and check the audit log in the dashboard.",
    ].join("\n"),
  };
}

/** FR-AUT-16: first sign-in from a browser and system not seen before. */
export function newDeviceEmail(to: string, device: string, at: Date): MailMessage {
  return {
    to,
    subject: "New sign-in to your dashboard",
    text: [
      `Someone signed in to the Tarakhuk Pukar dashboard from a new device: ${device}, on ${when(at)}.`,
      "",
      "If this was you, no action is needed.",
      "If not, reset your password and end other sessions from Account Settings.",
    ].join("\n"),
  };
}
