import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { SCHEDULER_INTERVAL_MS } from "../src/jobs/scheduler.js";
import {
  agent,
  buildApp,
  createOwner,
  FakeClock,
  resetDatabase,
  signedInOwner,
  type TestApp,
} from "./helpers.js";
import { SERVICE_FIELDS } from "./content-fixtures.js";

const ADMIN = "/api/v1/admin/content";
const PUBLIC = "/api/v1/public";
const DAY = 86_400_000;

let t: TestApp;
let clock: FakeClock;
const refreshed: string[][] = [];

beforeAll(() => {
  clock = new FakeClock();
  t = buildApp({}, undefined, { clock, afterCommit: (tags) => refreshed.push(tags) });
});
afterAll(async () => {
  await t.prisma.$disconnect();
});
beforeEach(async () => {
  await resetDatabase(t);
  clock.set(new Date("2026-12-30T10:00:00.000Z"));
  refreshed.length = 0;
});

type Owner = Awaited<ReturnType<typeof signedInOwner>>["agent"];
async function ownerAgent(): Promise<Owner> {
  await createOwner(t);
  return (await signedInOwner(t)).agent;
}
async function createScheduled(a: Owner, when: string, body: Record<string, unknown> = {}) {
  const made = await a
    .post(ADMIN)
    .send({ type: "SERVICE", content: SERVICE_FIELDS, title: "Timed", ...body });
  const res = await a
    .post(`${ADMIN}/${made.body.id}/schedule`)
    .send({ revision: made.body.revision, scheduledFor: when });
  expect(res.status).toBe(200);
  return res.body as { id: string; slug: string; revision: number };
}

describe("scheduled publication (FR-CNT-04)", () => {
  it("runs at least once a minute, well inside the five minutes the SRS allows", () => {
    expect(SCHEDULER_INTERVAL_MS).toBeLessThanOrEqual(60_000);
  });

  it("publishes an item when its time comes, and not before", async () => {
    const a = await ownerAgent();
    const item = await createScheduled(a, "2026-12-30T11:00:00.000Z");

    expect(await t.scheduler.runOnce()).toEqual({ published: 0, purged: 0 });
    expect((await agent(t).get(`${PUBLIC}/content/service/${item.slug}`)).status).toBe(404);

    clock.set(new Date("2026-12-30T11:01:00.000Z"));
    expect(await t.scheduler.runOnce()).toEqual({ published: 1, purged: 0 });
    const live = await agent(t).get(`${PUBLIC}/content/service/${item.slug}`);
    expect(live.status).toBe(200);
    expect((await a.get(`${ADMIN}/${item.id}`)).body).toMatchObject({
      state: "PUBLISHED",
      scheduledFor: null,
      publishedAt: "2026-12-30T11:01:00.000Z",
    });
    expect(refreshed).toEqual([["content", "content:service", "content:service:timed"]]);

    expect(await t.scheduler.runOnce()).toEqual({ published: 0, purged: 0 });
  });

  it("publishes the latest text, including changes made after it was scheduled", async () => {
    const a = await ownerAgent();
    const item = await createScheduled(a, "2026-12-30T11:00:00.000Z", {
      content: { ...SERVICE_FIELDS, shortDescription: "Early" },
    });
    await a
      .patch(`${ADMIN}/${item.id}`)
      .send({ revision: item.revision, content: { ...SERVICE_FIELDS, shortDescription: "Late" } });
    clock.set(new Date("2026-12-30T11:00:00.000Z"));
    await t.scheduler.runOnce();
    const live = await agent(t).get(`${PUBLIC}/content/service/${item.slug}`);
    expect(live.body.content).toEqual({ ...SERVICE_FIELDS, shortDescription: "Late" });
  });

  it("publishes once even when two runs overlap", async () => {
    const a = await ownerAgent();
    const item = await createScheduled(a, "2026-12-30T10:30:00.000Z");
    clock.set(new Date("2026-12-30T10:31:00.000Z"));
    const [one, two] = await Promise.all([t.scheduler.runOnce(), t.scheduler.runOnce()]);
    expect(one.published + two.published).toBe(1);
    const publishes = await t.prisma.contentVersion.count({
      where: { itemId: item.id, reason: "publish" },
    });
    expect(publishes).toBe(1);
    const entries = await t.prisma.auditEntry.count({
      where: { objectId: item.id, action: "content.published" },
    });
    expect(entries).toBe(1);
  });

  it("leaves alone items that were unscheduled or moved to Trash", async () => {
    const a = await ownerAgent();
    const one = await createScheduled(a, "2026-12-30T10:30:00.000Z", { title: "One" });
    const two = await createScheduled(a, "2026-12-30T10:30:00.000Z", { title: "Two" });
    await a.post(`${ADMIN}/${one.id}/unschedule`).send({ revision: one.revision });
    await a.post(`${ADMIN}/${two.id}/trash`).send({ revision: two.revision });
    clock.set(new Date("2026-12-30T11:00:00.000Z"));
    expect(await t.scheduler.runOnce()).toEqual({ published: 0, purged: 0 });
    expect((await a.get(`${ADMIN}/${one.id}`)).body.state).toBe("DRAFT");
    expect((await a.get(`${ADMIN}/${two.id}`)).body.state).toBe("TRASH");
  });

  it("returns an item that is no longer complete to Draft and records why", async () => {
    const a = await ownerAgent();
    const item = await createScheduled(a, "2026-12-30T10:30:00.000Z");
    await t.prisma.contentItem.update({ where: { id: item.id }, data: { title: " " } });
    clock.set(new Date("2026-12-30T11:00:00.000Z"));
    expect(await t.scheduler.runOnce()).toEqual({ published: 0, purged: 0 });
    expect((await a.get(`${ADMIN}/${item.id}`)).body.state).toBe("DRAFT");
    const failed = await t.prisma.auditEntry.findFirst({
      where: { objectId: item.id, action: "content.schedule_failed" },
    });
    expect(failed?.outcome).toBe("failure");
  });

  it("records a system publication in the audit log with no signed-in person", async () => {
    const a = await ownerAgent();
    const item = await createScheduled(a, "2026-12-30T10:30:00.000Z");
    clock.set(new Date("2026-12-30T11:00:00.000Z"));
    await t.scheduler.runOnce();
    const entry = await t.prisma.auditEntry.findFirst({
      where: { objectId: item.id, action: "content.published" },
    });
    expect(entry).toMatchObject({ actorId: null, outcome: "success" });
  });
});

describe("Trash removal after 30 days (FR-CNT-11, BR-05)", () => {
  it("keeps an item for 30 days, then removes it for good and frees its address", async () => {
    const a = await ownerAgent();
    const made = await a
      .post(ADMIN)
      .send({ type: "SERVICE", content: SERVICE_FIELDS, title: "Old news" });
    await a.post(`${ADMIN}/${made.body.id}/trash`).send({ revision: made.body.revision });

    clock.set(new Date(clock.now().getTime() + 29 * DAY));
    expect((await t.scheduler.runOnce()).purged).toBe(0);
    expect(await t.prisma.contentItem.count()).toBe(1);

    clock.set(new Date(clock.now().getTime() + 1 * DAY));
    expect((await t.scheduler.runOnce()).purged).toBe(1);
    expect(await t.prisma.contentItem.count()).toBe(0);
    expect((await a.get(`${ADMIN}/${made.body.id}`)).status).toBe(404);

    const again = await a
      .post(ADMIN)
      .send({ type: "SERVICE", content: SERVICE_FIELDS, title: "Old news" });
    expect(again.body.slug).toBe("old-news");

    const entry = await t.prisma.auditEntry.findFirst({
      where: { objectId: made.body.id, action: "content.purged" },
    });
    expect(entry).toMatchObject({ actorId: null, outcome: "success" });
  });

  it("removes the item's versions with it, and never touches items outside Trash", async () => {
    const a = await ownerAgent();
    const live = await a
      .post(ADMIN)
      .send({ type: "SERVICE", content: SERVICE_FIELDS, title: "Live" });
    await a.post(`${ADMIN}/${live.body.id}/publish`).send({ revision: live.body.revision });
    const gone = await a
      .post(ADMIN)
      .send({ type: "SERVICE", content: SERVICE_FIELDS, title: "Gone" });
    const published = await a
      .post(`${ADMIN}/${gone.body.id}/publish`)
      .send({ revision: gone.body.revision });
    await a.post(`${ADMIN}/${gone.body.id}/trash`).send({ revision: published.body.revision });

    clock.set(new Date(clock.now().getTime() + 40 * DAY));
    await t.scheduler.runOnce();
    expect(await t.prisma.contentItem.findMany({ select: { title: true } })).toEqual([
      { title: "Live" },
    ]);
    expect(await t.prisma.contentVersion.count({ where: { itemId: gone.body.id } })).toBe(0);
    expect(await t.prisma.contentVersion.count({ where: { itemId: live.body.id } })).toBe(1);
  });
});

describe("the scheduler as a process", () => {
  it("can be started and stopped without leaving a timer behind", async () => {
    t.scheduler.start();
    t.scheduler.start(); // a second start does nothing
    await t.scheduler.stop();
    await t.scheduler.stop();
  });
});
