import type { PrismaClient } from "../../generated/prisma/client.js";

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

  /** Never put passwords, codes, tokens or message text in `detail`. */
  async record(input: AuditInput): Promise<void> {
    try {
      await this.prisma.auditEntry.create({
        data: {
          actorId: input.actorId ?? null,
          action: input.action,
          objectType: input.objectType ?? null,
          objectId: input.objectId ?? null,
          outcome: input.outcome,
          ipAddress: input.ipAddress ?? null,
          userAgent: input.userAgent?.slice(0, 300) ?? null,
          detail: input.detail ?? undefined,
        },
      });
    } catch (err) {
      // An audit failure must not take down sign-in, but it must be visible.
      console.error("audit write failed", err);
    }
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
