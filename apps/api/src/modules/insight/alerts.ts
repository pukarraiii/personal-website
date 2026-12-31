import { AUTH_POLICY, type Permission } from "../../config/policy.js";
import type { Clock } from "../../lib/clock.js";
import type { AuditService } from "../audit/service.js";

// FR-DSH-05: things the Owner should look at. Each feature adds its own source when it is built
// (failed e-mail in Phase 6, storage in Phase 3, backups in Phase 8). The API sends a stable id and
// the facts; the web app turns them into plain words.
export type AlertSeverity = "info" | "warning" | "error";

export interface Alert {
  /** Stable, e.g. "security.account_locked". */
  id: string;
  severity: AlertSeverity;
  count: number;
  /** Start of the period the count covers. */
  since: Date;
  latestAt: Date | null;
}

export interface AlertSource {
  /** Only a role holding this permission sees what the source reports. */
  permission: Permission;
  collect(): Promise<Alert[]>;
}

/** Failed sign-ins, failed codes, locks and new-device sign-ins in the last few days. */
export function securityAlertSource(audit: AuditService, clock: Clock): AlertSource {
  return {
    permission: "audit:read",
    async collect() {
      const since = new Date(
        clock.now().getTime() - AUTH_POLICY.securityAlertWindowDays * 86_400_000,
      );
      const s = await audit.securitySummary(since);
      const candidates: [string, AlertSeverity, { count: number; latest: Date | null }][] = [
        ["security.account_locked", "warning", s.accountLocked],
        ["security.second_factor_failed", "warning", s.secondFactorFailed],
        ["security.sign_in_failed", "info", s.signInFailed],
        ["security.new_device", "info", s.newDevice],
      ];
      return candidates
        .filter(([, , found]) => found.count > 0)
        .map(([id, severity, found]) => ({
          id,
          severity,
          count: found.count,
          since,
          latestAt: found.latest,
        }));
    },
  };
}
