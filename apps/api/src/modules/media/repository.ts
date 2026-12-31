import type { MediaKind, Prisma, PrismaClient } from "../../generated/prisma/client.js";

export type Db = Prisma.TransactionClient;

// All Prisma calls for media live here (apps/api/CLAUDE.md rule 2).
export class MediaRepository {
  constructor(private readonly prisma: PrismaClient) {}

  transaction<T>(work: (tx: Db) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(work);
  }

  get client(): Db {
    return this.prisma;
  }

  insert(db: Db, data: Prisma.MediaAssetUncheckedCreateInput) {
    return db.mediaAsset.create({ data });
  }

  find(db: Db, id: string) {
    return db.mediaAsset.findUnique({ where: { id } });
  }

  findMany(db: Db, ids: string[]) {
    return db.mediaAsset.findMany({ where: { id: { in: ids } } });
  }

  update(db: Db, id: string, data: Prisma.MediaAssetUncheckedUpdateInput) {
    return db.mediaAsset.update({ where: { id }, data });
  }

  remove(db: Db, id: string) {
    return db.mediaAsset.delete({ where: { id } });
  }

  list(
    db: Db,
    filter: {
      q?: string | undefined;
      kind?: MediaKind | undefined;
      limit: number;
      before?: Date | undefined;
    },
  ) {
    const q = filter.q?.trim();
    return db.mediaAsset.findMany({
      where: {
        ...(filter.kind ? { kind: filter.kind } : {}),
        ...(filter.before ? { createdAt: { lt: filter.before } } : {}),
        ...(q
          ? {
              OR: [
                { title: { contains: q, mode: "insensitive" } },
                { originalName: { contains: q, mode: "insensitive" } },
                { altText: { contains: q, mode: "insensitive" } },
                { caption: { contains: q, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      take: filter.limit,
    });
  }

  async storageTotals(db: Db) {
    const total = await db.mediaAsset.aggregate({ _sum: { bytes: true }, _count: { _all: true } });
    return { bytes: total._sum.bytes ?? 0, items: total._count._all };
  }
}
