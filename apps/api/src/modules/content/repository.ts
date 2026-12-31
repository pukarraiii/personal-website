import type {
  ContentState,
  ContentType,
  Prisma,
  PrismaClient,
} from "../../generated/prisma/client.js";

/** A transaction, or the client itself: both have the same model methods. */
export type Db = Prisma.TransactionClient;

export type ItemWithLive = Prisma.ContentItemGetPayload<{ include: { publishedVersion: true } }>;

// All Prisma calls for content live here (apps/api/CLAUDE.md rule 2). Rules live in the service.
export class ContentRepository {
  constructor(private readonly prisma: PrismaClient) {}

  transaction<T>(work: (tx: Db) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(work);
  }

  get client(): Db {
    return this.prisma;
  }

  findById(db: Db, id: string): Promise<ItemWithLive | null> {
    return db.contentItem.findUnique({ where: { id }, include: { publishedVersion: true } });
  }

  findBySlug(db: Db, type: ContentType, slug: string) {
    return db.contentItem.findUnique({ where: { type_slug: { type, slug } } });
  }

  insert(
    db: Db,
    data: { type: ContentType; title: string; slug: string; draft: Prisma.InputJsonValue },
  ) {
    return db.contentItem.create({ data, include: { publishedVersion: true } });
  }

  /**
   * Changes an item only if nobody saved since `revision` was read (FR-CNT-13). Returns false when
   * the revision no longer matches. The revision goes up by one on success.
   */
  async updateWithRevision(
    db: Db,
    id: string,
    revision: number,
    data: Prisma.ContentItemUncheckedUpdateManyInput,
  ): Promise<boolean> {
    const { count } = await db.contentItem.updateMany({
      where: { id, revision },
      data: { ...data, revision: { increment: 1 } },
    });
    return count === 1;
  }

  setPublishedVersion(db: Db, id: string, versionId: string) {
    return db.contentItem.update({ where: { id }, data: { publishedVersionId: versionId } });
  }

  list(
    db: Db,
    filter: {
      type?: ContentType | undefined;
      state?: ContentState | undefined;
      limit: number;
      before?: Date | undefined;
    },
  ) {
    return db.contentItem.findMany({
      where: {
        ...(filter.type ? { type: filter.type } : {}),
        ...(filter.state ? { state: filter.state } : {}),
        ...(filter.before ? { updatedAt: { lt: filter.before } } : {}),
      },
      include: { publishedVersion: true },
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      take: filter.limit,
    });
  }

  // ----- versions -----

  async nextVersionNumber(db: Db, itemId: string): Promise<number> {
    const last = await db.contentVersion.aggregate({
      where: { itemId },
      _max: { number: true },
    });
    return (last._max.number ?? 0) + 1;
  }

  createVersion(
    db: Db,
    data: {
      itemId: string;
      number: number;
      title: string;
      slug: string;
      content: Prisma.InputJsonValue;
      authorId: string | null;
      reason: string;
    },
  ) {
    return db.contentVersion.create({ data });
  }

  /** Removes versions older than the newest `keep`, never the one that is live. */
  async pruneVersions(
    db: Db,
    itemId: string,
    newestNumber: number,
    keep: number,
    liveId: string | null,
  ) {
    await db.contentVersion.deleteMany({
      where: {
        itemId,
        number: { lte: newestNumber - keep },
        ...(liveId ? { id: { not: liveId } } : {}),
      },
    });
  }

  versions(db: Db, itemId: string) {
    return db.contentVersion.findMany({
      where: { itemId },
      orderBy: { number: "desc" },
      select: {
        number: true,
        title: true,
        slug: true,
        reason: true,
        authorId: true,
        createdAt: true,
      },
    });
  }

  findVersion(db: Db, itemId: string, number: number) {
    return db.contentVersion.findUnique({ where: { itemId_number: { itemId, number } } });
  }

  // ----- redirects -----

  findRedirect(db: Db, fromPath: string) {
    return db.redirect.findUnique({ where: { fromPath } });
  }

  deleteRedirectFrom(db: Db, fromPath: string) {
    return db.redirect.deleteMany({ where: { fromPath } });
  }

  /** Points every redirect that ended at `oldTo` at `newTo`, so there are never chains. */
  repointRedirects(db: Db, oldTo: string, newTo: string) {
    return db.redirect.updateMany({ where: { toPath: oldTo }, data: { toPath: newTo } });
  }

  saveRedirect(db: Db, fromPath: string, toPath: string) {
    return db.redirect.upsert({
      where: { fromPath },
      create: { fromPath, toPath },
      update: { toPath },
    });
  }

  // ----- where media is used (FR-MED-09) -----

  /**
   * Items whose working copy or live copy mention a library item. `id` is a validated UUID, so it
   * holds no characters that mean anything to LIKE.
   */
  findReferencing(db: Db, mediaId: string) {
    const pattern = `%${mediaId}%`;
    return db.$queryRaw<{ id: string; type: string; title: string; state: string }[]>`
      SELECT DISTINCT i.id, i.type::text AS type, i.title, i.state::text AS state
      FROM content_item i
      LEFT JOIN content_version v ON v.id = i."publishedVersionId"
      WHERE i.draft::text ILIKE ${pattern} OR v.content::text ILIKE ${pattern}
      ORDER BY i.title`;
  }

  // ----- overview -----

  async countByState(db: Db): Promise<Partial<Record<ContentState, number>>> {
    const rows = await db.contentItem.groupBy({ by: ["state"], _count: { _all: true } });
    return Object.fromEntries(rows.map((row) => [row.state, row._count._all]));
  }

  upcomingScheduled(db: Db, limit: number) {
    return db.contentItem.findMany({
      where: { state: "SCHEDULED", scheduledFor: { not: null } },
      orderBy: { scheduledFor: "asc" },
      select: { id: true, type: true, title: true, scheduledFor: true },
      take: limit,
    });
  }

  // ----- jobs -----

  /** Scheduled items whose time has come, oldest first. */
  async dueIds(db: Db, now: Date, limit: number): Promise<string[]> {
    const rows = await db.contentItem.findMany({
      where: { state: "SCHEDULED", scheduledFor: { lte: now } },
      orderBy: { scheduledFor: "asc" },
      select: { id: true },
      take: limit,
    });
    return rows.map((row) => row.id);
  }

  /**
   * Takes the row for this transaction if it is still due and no other run holds it. A second
   * scheduler run (or a second server) skips it instead of publishing twice.
   */
  async lockDue(db: Db, id: string, now: Date): Promise<boolean> {
    const rows = await db.$queryRaw<{ id: string }[]>`
      SELECT id FROM content_item
      WHERE id = ${id} AND state = 'SCHEDULED' AND "scheduledFor" <= ${now}
      FOR UPDATE SKIP LOCKED`;
    return rows.length === 1;
  }

  /** Items that have been in Trash since `cutoff` or earlier. */
  async trashedBefore(db: Db, cutoff: Date, limit: number) {
    return db.contentItem.findMany({
      where: { state: "TRASH", trashedAt: { lte: cutoff } },
      orderBy: { trashedAt: "asc" },
      select: { id: true, type: true, slug: true },
      take: limit,
    });
  }

  deleteItem(db: Db, id: string) {
    return db.contentItem.deleteMany({ where: { id, state: "TRASH" } });
  }

  // ----- public reads (BR-01: published only) -----

  listPublished(db: Db, type: ContentType, limit: number) {
    return db.contentItem.findMany({
      where: { type, state: "PUBLISHED", publishedVersionId: { not: null } },
      include: { publishedVersion: true },
      orderBy: [{ sortOrder: "asc" }, { publishedAt: "desc" }],
      take: limit,
    });
  }

  findPublished(db: Db, type: ContentType, slug: string) {
    return db.contentItem.findFirst({
      where: { type, publishedSlug: slug, state: "PUBLISHED", publishedVersionId: { not: null } },
      include: { publishedVersion: true },
    });
  }
}
