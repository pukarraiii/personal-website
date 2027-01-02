import {
  Prisma,
  type ContentState,
  type ContentType,
  type PrismaClient,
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
    data: {
      type: ContentType;
      title: string;
      slug: string;
      draft: Prisma.InputJsonValue;
      system?: boolean;
    },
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
      q?: string | undefined;
      categoryId?: string | undefined;
      sort: "updated" | "title" | "published" | "order";
      limit: number;
      before?: Date | undefined;
    },
  ) {
    const q = filter.q?.trim();
    const orderBy: Prisma.ContentItemOrderByWithRelationInput[] =
      filter.sort === "title"
        ? [{ title: "asc" }, { id: "asc" }]
        : filter.sort === "published"
          ? [{ publishedAt: { sort: "desc", nulls: "last" } }, { id: "asc" }]
          : filter.sort === "order"
            ? [{ sortOrder: "asc" }, { title: "asc" }, { id: "asc" }]
            : [{ updatedAt: "desc" }, { id: "asc" }];
    return db.contentItem.findMany({
      where: {
        ...(filter.type ? { type: filter.type } : {}),
        ...(filter.state ? { state: filter.state } : {}),
        ...(q ? { title: { contains: q, mode: "insensitive" as const } } : {}),
        ...(filter.categoryId
          ? { draft: { path: ["categoryIds"], array_contains: [filter.categoryId] } }
          : {}),
        // Paging by time only makes sense when newest-changed comes first.
        ...(filter.before && filter.sort === "updated" ? { updatedAt: { lt: filter.before } } : {}),
      },
      include: { publishedVersion: true },
      orderBy,
      take: filter.limit,
    });
  }

  // ----- order (FR-CNT-12) -----

  /** Ids of the items that can be ordered (everything not in Trash), in the current order. */
  async orderableIds(db: Db, type: ContentType): Promise<string[]> {
    const rows = await db.contentItem.findMany({
      where: { type, state: { not: "TRASH" } },
      orderBy: [{ sortOrder: "asc" }, { title: "asc" }, { id: "asc" }],
      select: { id: true },
    });
    return rows.map((row) => row.id);
  }

  async setSortOrders(db: Db, ids: string[]) {
    for (const [index, id] of ids.entries()) {
      await db.contentItem.update({ where: { id }, data: { sortOrder: index } });
    }
  }

  // ----- the locked Home page -----

  findSystem(db: Db, slug: string) {
    return db.contentItem.findFirst({
      where: { type: "PAGE", slug, system: true },
      include: { publishedVersion: true },
    });
  }

  // ----- references from content (FR-SVM-05, FR-PRM-08, FR-PGM-07) -----

  /** How many of these ids exist as items of the type (not in Trash). */
  async existingContentIds(db: Db, type: ContentType, ids: string[]): Promise<Set<string>> {
    if (ids.length === 0) return new Set();
    const rows = await db.contentItem.findMany({
      where: { type, id: { in: ids }, state: { not: "TRASH" } },
      select: { id: true },
    });
    return new Set(rows.map((r) => r.id));
  }

  async existingTaxonomyIds(db: Db, kind: "category" | "tag", ids: string[]): Promise<Set<string>> {
    if (ids.length === 0) return new Set();
    const rows =
      kind === "category"
        ? await db.category.findMany({ where: { id: { in: ids } }, select: { id: true } })
        : await db.tag.findMany({ where: { id: { in: ids } }, select: { id: true } });
    return new Set(rows.map((r) => r.id));
  }

  /** Projects whose working copy or live copy lists this category or tag. `id` is a validated UUID. */
  findProjectsUsing(db: Db, field: "categoryIds" | "tagIds", id: string) {
    const key = field;
    return db.$queryRaw<{ id: string; title: string; state: string }[]>`
      SELECT DISTINCT i.id, i.title, i.state::text AS state
      FROM content_item i
      LEFT JOIN content_version v ON v.id = i."publishedVersionId"
      WHERE i.type::text = 'PROJECT' AND i.state::text <> 'TRASH'
        AND ((i.draft -> ${key}) @> to_jsonb(${id}::text) OR (v.content -> ${key}) @> to_jsonb(${id}::text))
      ORDER BY i.title`;
  }

  /** Other items (not in Trash) whose working copy or live copy mentions this id (FR-SVM-05). */
  findMentioning(db: Db, id: string) {
    const pattern = `%${id}%`;
    return db.$queryRaw<{ id: string; type: string; title: string; state: string }[]>`
      SELECT DISTINCT i.id, i.type::text AS type, i.title, i.state::text AS state
      FROM content_item i
      LEFT JOIN content_version v ON v.id = i."publishedVersionId"
      WHERE i.id <> ${id} AND i.state::text <> 'TRASH'
        AND (i.draft::text ILIKE ${pattern} OR v.content::text ILIKE ${pattern})
      ORDER BY i.title`;
  }

  updateVersionContent(db: Db, versionId: string, content: Prisma.InputJsonValue) {
    return db.contentVersion.update({ where: { id: versionId }, data: { content } });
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

  listRedirects(db: Db) {
    return db.redirect.findMany({ orderBy: { fromPath: "asc" }, take: 1000 });
  }

  findRedirectById(db: Db, id: string) {
    return db.redirect.findUnique({ where: { id } });
  }

  deleteRedirectById(db: Db, id: string) {
    return db.redirect.delete({ where: { id } });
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

  /**
   * One page of live items in the Owner's order (BR-01: published only). The filters look inside the
   * live copy's fields, never the working copy. Returns one more than `limit` so the caller can tell
   * whether there is a next page.
   */
  async listPublished(
    db: Db,
    type: ContentType,
    query: {
      limit: number;
      offset: number;
      ids?: string[] | undefined;
      categoryId?: string | undefined;
      tagId?: string | undefined;
      audience?: string | undefined;
    },
  ) {
    const has = (field: string, value: string) =>
      Prisma.sql`AND (v.content -> ${field}) @> to_jsonb(${value}::text)`;
    const order = await db.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT i.id
      FROM content_item i
      JOIN content_version v ON v.id = i."publishedVersionId"
      WHERE i.type::text = ${type} AND i.state::text = 'PUBLISHED'
        ${query.ids ? Prisma.sql`AND i.id = ANY(${query.ids}::text[])` : Prisma.empty}
        ${query.categoryId ? has("categoryIds", query.categoryId) : Prisma.empty}
        ${query.tagId ? has("tagIds", query.tagId) : Prisma.empty}
        ${query.audience ? has("audience", query.audience) : Prisma.empty}
      ORDER BY i."sortOrder" ASC, i."publishedAt" DESC, i.id ASC
      LIMIT ${query.limit + 1} OFFSET ${query.offset}`);
    const ids = order.map((row) => row.id);
    const rows = await db.contentItem.findMany({
      where: { id: { in: ids } },
      include: { publishedVersion: true },
    });
    const byId = new Map(rows.map((row) => [row.id, row]));
    return ids.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []));
  }

  /** How many live projects use a category or tag (the public filter lists only those in use). */
  async countPublishedProjectsUsing(db: Db, field: "categoryIds" | "tagIds", id: string) {
    const rows = await db.$queryRaw<{ count: bigint }[]>`
      SELECT COUNT(*)::bigint AS count
      FROM content_item i
      JOIN content_version v ON v.id = i."publishedVersionId"
      WHERE i.type::text = 'PROJECT' AND i.state::text = 'PUBLISHED'
        AND (v.content -> ${field}) @> to_jsonb(${id}::text)`;
    return Number(rows[0]?.count ?? 0);
  }

  findPublished(db: Db, type: ContentType, slug: string) {
    return db.contentItem.findFirst({
      where: { type, publishedSlug: slug, state: "PUBLISHED", publishedVersionId: { not: null } },
      include: { publishedVersion: true },
    });
  }
}
