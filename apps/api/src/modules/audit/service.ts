import type { Prisma, PrismaClient } from "../../generated/prisma/client.js";

export interface AuditInput {
  actorId?: string | null;
  action: string;
  objectType?: string;
  objectId?: string;
  outcome: "success" | "failure";
  ipAddress?: string | null;
  userAgent?: string | null;
  detail?: Record<string, string | number | boolean | null>;
}

export interface AuditFilter {
  limit: number;
  /** Paging: only entries older than this. */
  before?: Date | undefined;
  from?: Date | undefined;
  to?: Date | undefined;
  action?: string | undefined;
  outcome?: "success" | "failure" | undefined;
}

export class AuditService {
  constructor(private readonly prisma: PrismaClient) {}

  private data(input: AuditInput) {
    return {
      actorId: input.actorId ?? null,
      action: input.action,
      objectType: input.objectType ?? null,
      objectId: input.objectId ?? null,
      outcome: input.outcome,
      ipAddress: input.ipAddress ?? null,
      userAgent: input.userAgent?.slice(0, 300) ?? null,
      detail: input.detail ?? undefined,
    };
  }

  /**
   * Writes the entry inside the caller's transaction, so a change and its audit entry succeed or
   * fail together (apps/api/CLAUDE.md rule 11, FR-CNT-14). Unlike `record`, a failure is thrown.
   */
  async recordIn(tx: Prisma.TransactionClient, input: AuditInput): Promise<void> {
    await tx.auditEntry.create({ data: this.data(input) });
  }

  /** Never put passwords, codes, tokens or message text in `detail`. */
  async record(input: AuditInput): Promise<void> {
    try {
      await this.prisma.auditEntry.create({ data: this.data(input) });
    } catch (err) {
      // An audit failure must not take down sign-in, but it must be visible.
      console.error("audit write failed", err);
    }
  }

  /**
   * Counts of security-relevant events since a time, for the Overview (FR-DSH-05). Counts and times
   * only: nothing about who or from where.
   */
  async securitySummary(since: Date) {
    const actions = ["auth.sign_in_failed", "auth.second_factor_failed", "auth.account_locked"];
    const rows = await this.prisma.auditEntry.groupBy({
      by: ["action"],
      where: { action: { in: actions }, createdAt: { gte: since } },
      _count: { _all: true },
      _max: { createdAt: true },
    });
    const newDevice = await this.prisma.auditEntry.aggregate({
      where: {
        action: "auth.alert_sent",
        createdAt: { gte: since },
        detail: { path: ["kind"], equals: "new_device" },
      },
      _count: { _all: true },
      _max: { createdAt: true },
    });
    const byAction = new Map(
      rows.map((r) => [r.action, { count: r._count._all, latest: r._max.createdAt }]),
    );
    return {
      signInFailed: byAction.get("auth.sign_in_failed") ?? { count: 0, latest: null },
      secondFactorFailed: byAction.get("auth.second_factor_failed") ?? { count: 0, latest: null },
      accountLocked: byAction.get("auth.account_locked") ?? { count: 0, latest: null },
      newDevice: { count: newDevice._count._all, latest: newDevice._max.createdAt },
    };
  }

  /** FR-AUD-05: view and filter. Bounded: at most 100 rows a call, newest first. */
  async list(filter: AuditFilter) {
    const { limit, before, from, to, action, outcome } = filter;
    const createdAt = {
      ...(from ? { gte: from } : {}),
      ...(to ? { lte: to } : {}),
      ...(before ? { lt: before } : {}),
    };
    return this.prisma.auditEntry.findMany({
      where: {
        ...(Object.keys(createdAt).length ? { createdAt } : {}),
        ...(action ? { action } : {}),
        ...(outcome ? { outcome } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: Math.min(Math.max(limit, 1), 100),
      select: {
        id: true,
        actorId: true,
        action: true,
        objectType: true,
        objectId: true,
        outcome: true,
        createdAt: true,
      },
    });
  }
}
