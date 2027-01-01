import type { Prisma, PrismaClient } from "../../generated/prisma/client.js";

export type Db = Prisma.TransactionClient;
export type Kind = "categories" | "tags";
export interface TaxonomyRow {
  id: string;
  name: string;
  slug: string;
}

// All Prisma calls for categories and tags (apps/api/CLAUDE.md rule 2).
export class TaxonomyRepository {
  constructor(private readonly prisma: PrismaClient) {}

  transaction<T>(work: (tx: Db) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(work);
  }

  get client(): Db {
    return this.prisma;
  }

  list(db: Db, kind: Kind): Promise<TaxonomyRow[]> {
    return kind === "categories"
      ? db.category.findMany({ orderBy: { name: "asc" } })
      : db.tag.findMany({ orderBy: { name: "asc" } });
  }

  find(db: Db, kind: Kind, id: string): Promise<TaxonomyRow | null> {
    return kind === "categories"
      ? db.category.findUnique({ where: { id } })
      : db.tag.findUnique({ where: { id } });
  }

  findBySlug(db: Db, kind: Kind, slug: string): Promise<TaxonomyRow | null> {
    return kind === "categories"
      ? db.category.findUnique({ where: { slug } })
      : db.tag.findUnique({ where: { slug } });
  }

  create(db: Db, kind: Kind, data: { name: string; slug: string }): Promise<TaxonomyRow> {
    return kind === "categories" ? db.category.create({ data }) : db.tag.create({ data });
  }

  rename(db: Db, kind: Kind, id: string, name: string): Promise<TaxonomyRow> {
    return kind === "categories"
      ? db.category.update({ where: { id }, data: { name } })
      : db.tag.update({ where: { id }, data: { name } });
  }

  async remove(db: Db, kind: Kind, id: string): Promise<void> {
    if (kind === "categories") await db.category.delete({ where: { id } });
    else await db.tag.delete({ where: { id } });
  }

  async nameTaken(db: Db, kind: Kind, name: string, exceptId?: string): Promise<boolean> {
    const where = {
      name: { equals: name, mode: "insensitive" as const },
      ...(exceptId ? { id: { not: exceptId } } : {}),
    };
    const found =
      kind === "categories"
        ? await db.category.findFirst({ where, select: { id: true } })
        : await db.tag.findFirst({ where, select: { id: true } });
    return found !== null;
  }
}
