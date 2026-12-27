import type { PrismaClient } from "../../generated/prisma/client.js";
import { AUTH_POLICY } from "../../config/policy.js";

// FR-AUT-09: lock sign-in after repeated failures. Keyed by e-mail whether or not the
// account exists, so behaviour never reveals which e-mails are real (FR-AUT-10).
export class LoginThrottle {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly now: () => Date = () => new Date(),
  ) {}

  private key(email: string) {
    return email.trim().toLowerCase();
  }

  async isLocked(email: string): Promise<boolean> {
    const row = await this.prisma.loginThrottle.findUnique({
      where: { emailKey: this.key(email) },
    });
    return !!row?.lockedUntil && row.lockedUntil > this.now();
  }

  /** Returns true when this failure caused a lock. */
  async recordFailure(email: string): Promise<boolean> {
    const emailKey = this.key(email);
    const row = await this.prisma.loginThrottle.findUnique({ where: { emailKey } });
    const expiredLock = row?.lockedUntil && row.lockedUntil <= this.now();
    const failedCount = (expiredLock ? 0 : (row?.failedCount ?? 0)) + 1;
    const locks = failedCount >= AUTH_POLICY.maxFailedSignIns;
    const lockedUntil = locks
      ? new Date(this.now().getTime() + AUTH_POLICY.lockSeconds * 1000)
      : null;
    await this.prisma.loginThrottle.upsert({
      where: { emailKey },
      create: { emailKey, failedCount: locks ? 0 : failedCount, lockedUntil },
      update: { failedCount: locks ? 0 : failedCount, lockedUntil },
    });
    return locks;
  }

  async reset(email: string): Promise<void> {
    await this.prisma.loginThrottle.deleteMany({ where: { emailKey: this.key(email) } });
  }
}
