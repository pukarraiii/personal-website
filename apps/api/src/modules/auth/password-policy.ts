import { AUTH_POLICY } from "../../config/policy.js";
import { COMMON_PASSWORDS } from "./common-passwords.js";

// FR-AUT-07: reject commonly used values. A small hand-picked set plus a bundled public list of
// common passwords (common-passwords.ts). A fuller or breached-password service could replace
// this behind the same function.
const COMMON = new Set(
  [
    "password1234",
    "passwordpassword",
    "123456789012",
    "1234567890123",
    "qwertyuiop12",
    "qwertyuiopasdf",
    "iloveyou1234",
    "administrator",
    "welcome12345",
    "letmein12345",
    "changeme1234",
    "password12345",
    "123123123123",
    "000000000000",
    "111111111111",
    "abcdefghijkl",
    "abcd12345678",
    ...COMMON_PASSWORDS,
  ].map((p) => p.toLowerCase()),
);

export type PasswordProblem = "too_short" | "too_long" | "too_common" | "contains_email";

/** FR-AUT-05/06: length only, no composition rules; any Unicode and spaces are allowed. */
export function checkPassword(password: string, email?: string): PasswordProblem | null {
  const length = [...password].length;
  if (length < AUTH_POLICY.passwordMinLength) return "too_short";
  if (length > AUTH_POLICY.passwordMaxLength) return "too_long";
  if (COMMON.has(password.toLowerCase())) return "too_common";
  const local = email?.split("@")[0]?.toLowerCase();
  if (local && local.length >= 4 && password.toLowerCase().includes(local)) return "contains_email";
  return null;
}

export const PASSWORD_PROBLEM_MESSAGE: Record<PasswordProblem, string> = {
  too_short: `Use at least ${AUTH_POLICY.passwordMinLength} characters.`,
  too_long: `Use at most ${AUTH_POLICY.passwordMaxLength} characters.`,
  too_common: "That password is too common. Choose a different one.",
  contains_email: "The password must not contain your e-mail name.",
};
