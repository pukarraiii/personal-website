import type { MenuKind, Prisma, PrismaClient } from "../../generated/prisma/client.js";

export type Db = Prisma.TransactionClient;

const withTarget = {
  content: { select: { id: true, type: true, title: true, state: true, publishedSlug: true } },
} as const;
export type MenuRow = Prisma.MenuEntryGetPayload<{ include: typeof withTarget }>;

// All Prisma calls for menus (apps/api/CLAUDE.md rule 2).
export class MenuRepository {
  constructor(private readonly prisma: PrismaClient) {}

  transaction<T>(work: (tx: Db) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(work);
  }

  get client(): Db {
    return this.prisma;
  }

  list(db: Db, menu?: MenuKind) {
    return db.menuEntry.findMany({
      where: menu ? { menu } : {},
      include: withTarget,
      orderBy: [{ menu: "asc" }, { position: "asc" }],
    });
  }

  find(db: Db, id: string) {
    return db.menuEntry.findUnique({ where: { id }, include: withTarget });
  }

  async nextPosition(db: Db, menu: MenuKind): Promise<number> {
    const last = await db.menuEntry.aggregate({ where: { menu }, _max: { position: true } });
    return (last._max.position ?? -1) + 1;
  }

  create(db: Db, data: Prisma.MenuEntryUncheckedCreateInput) {
    return db.menuEntry.create({ data, include: withTarget });
  }

  update(db: Db, id: string, data: Prisma.MenuEntryUncheckedUpdateInput) {
    return db.menuEntry.update({ where: { id }, data, include: withTarget });
  }

  remove(db: Db, id: string) {
    return db.menuEntry.delete({ where: { id } });
  }

  /** Lists the content item a menu entry may point at (must exist and not be in Trash). */
  findTarget(db: Db, id: string) {
    return db.contentItem.findUnique({
      where: { id },
      select: { id: true, type: true, state: true, slug: true },
    });
  }

  /** Renumbers a menu in two steps so the "position is unique" rule holds at every moment. */
  async setPositions(db: Db, ids: string[]) {
    for (const [index, id] of ids.entries()) {
      await db.menuEntry.update({ where: { id }, data: { position: -(index + 1) } });
    }
    for (const [index, id] of ids.entries()) {
      await db.menuEntry.update({ where: { id }, data: { position: index } });
    }
  }
}
