import { AUTH_POLICY } from "../../config/policy.js";

/** FR-AUT-15: one rule for "signed in recently enough", used by the route guard and the auth hook. */
export function isFresh(signedInAt: Date, now: Date = new Date()): boolean {
  return now.getTime() - signedInAt.getTime() <= AUTH_POLICY.freshSignInSeconds * 1000;
}

/** Better Auth paths that change the password or the second factor (FR-AUT-15). */
export const FRESH_SIGN_IN_PATHS: ReadonlySet<string> = new Set([
  "/change-password",
  "/two-factor/enable",
  "/two-factor/disable",
  "/two-factor/generate-backup-codes",
]);
