import type { Prisma, PrismaClient } from "../../generated/prisma/client.js";

export type Db = Prisma.TransactionClient;

// All Prisma calls for settings live here (apps/api/CLAUDE.md rule 2).
export class SettingsRepository {
  constructor(private readonly prisma: PrismaClient) {}

  transaction<T>(work: (tx: Db) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(work);
  }

  get client(): Db {
    return this.prisma;
  }

  all(db: Db) {
    return db.siteSetting.findMany({ select: { key: true, value: true } });
  }

  find(db: Db, key: string) {
    return db.siteSetting.findUnique({ where: { key }, select: { key: true, value: true } });
  }

  save(db: Db, key: string, value: Prisma.InputJsonValue, userId: string) {
    return db.siteSetting.upsert({
      where: { key },
      create: { key, value, updatedById: userId },
      update: { value, updatedById: userId },
    });
  }
}
