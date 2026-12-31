// All values the SRS marks "(proposed)" for sign-in and sessions live here (OI-04).
// Change them in one place once the Owner confirms them.
export const AUTH_POLICY = {
  /** FR-AUT-05: at least 12 characters; at least 64 must be accepted. */
  passwordMinLength: 12,
  passwordMaxLength: 128,
  /** FR-AUT-09 (proposed): lock after N consecutive failed attempts. */
  maxFailedSignIns: 5,
  /** FR-AUT-09 (proposed): lock length in seconds (15 minutes). */
  lockSeconds: 15 * 60,
  /** FR-AUT-13 (proposed): idle timeout in seconds (30 minutes). */
  sessionIdleSeconds: 30 * 60,
  /** FR-AUT-13 (proposed): absolute maximum session age in seconds (12 hours). */
  sessionMaxSeconds: 12 * 60 * 60,
  /** FR-AUT-11 (proposed): password reset link validity in seconds (30 minutes). */
  resetLinkSeconds: 30 * 60,
  /** FR-AUT-11 (proposed): reset-link requests allowed per IP per window, so the form cannot flood the inbox. */
  resetRequestLimit: 5,
  resetRequestWindowSeconds: 15 * 60,
  /** FR-AUT-13 (proposed): the Dashboard asks "Stay signed in?" this long before the idle limit, in seconds. */
  idleWarningSeconds: 5 * 60,
  /** FR-AUT-13 (proposed): while the Owner is active the Dashboard refreshes the session at most this often, in seconds. */
  activityRefreshSeconds: 5 * 60,
  /** FR-DSH-05 (proposed): the Overview reports security events from this many days back. */
  securityAlertWindowDays: 7,
  /** FR-AUD-04 (proposed): audit entries are kept 12 months. The deletion job comes with the retention tasks. */
  auditRetentionDays: 365,
  /** FR-AUT-15: how recent a sign-in must be for sensitive actions, in seconds. */
  freshSignInSeconds: 5 * 60,
} as const;

/** FR-ACC-01/06: one role in v1.0; permissions are checked by name so roles can be added. */
export const PERMISSIONS = [
  "content:manage",
  "media:manage",
  "enquiries:manage",
  "settings:manage",
  "account:manage",
  "audit:read",
  "data:export",
  "backup:restore",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const ROLE_PERMISSIONS: Record<string, readonly Permission[]> = {
  owner: PERMISSIONS,
};
