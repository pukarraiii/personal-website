import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AUTH_POLICY } from "../src/config/policy.js";
import { PAGE_FIELDS, SERVICE_FIELDS } from "./content-fixtures.js";
import {
  agent,
  buildApp,
  createOwner,
  FakeClock,
  OWNER_EMAIL,
  resetDatabase,
  signedInOwner,
  signIn,
  totp,
  type TestApp,
} from "./helpers.js";

const OVERVIEW = "/api/v1/admin/overview";
const CONTENT = "/api/v1/admin/content";
const DAY = 86_400_000;

let t: TestApp;
let clock: FakeClock;
beforeAll(() => {
  clock = new FakeClock(new Date());
  t = buildApp({}, undefined, { clock });
});
afterAll(async () => {
  await t.prisma.$disconnect();
});
beforeEach(async () => {
  await resetDatabase(t);
  clock.set(new Date());
});

type Owner = Awaited<ReturnType<typeof signedInOwner>>["agent"];
async function ownerAgent() {
  await createOwner(t);
  return signedInOwner(t);
}
const get = async (a: Owner) => (await a.get(OVERVIEW)).body;

async function createItem(a: Owner, title: string, type = "SERVICE") {
  const res = await a
    .post(CONTENT)
    .send({ type, title, content: type === "SERVICE" ? SERVICE_FIELDS : PAGE_FIELDS });
  return res.body as { id: string; revision: number };
}

describe("the session policy the Dashboard asks for (FR-AUT-13)", () => {
  it("is returned with the account, from the one config place", async () => {
    const { agent: a } = await ownerAgent();
    const me = await a.get("/api/v1/admin/account/me");
    expect(me.body.session).toEqual({
      idleSeconds: AUTH_POLICY.sessionIdleSeconds,
      warnBeforeSeconds: AUTH_POLICY.idleWarningSeconds,
      refreshEverySeconds: AUTH_POLICY.activityRefreshSeconds,
    });
    expect(AUTH_POLICY.idleWarningSeconds).toBeLessThan(AUTH_POLICY.sessionIdleSeconds);
  });
});

describe("overview access (FR-ACC-02..04)", () => {
  it("needs a session", async () => {
    expect((await agent(t).get(OVERVIEW)).status).toBe(401);
  });

  it("shows a role only the parts it may see: none without the permissions", async () => {
    await createOwner(t, "someone-else");
    const { agent: a } = await signedInOwner(t);
    const res = await a.get(OVERVIEW);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({});
  });
});

describe("content counts and scheduled items (FR-DSH-02)", () => {
  it("starts at zero in every state", async () => {
    const { agent: a } = await ownerAgent();
    const body = await get(a);
    expect(body.content).toEqual({
      counts: { DRAFT: 0, SCHEDULED: 0, PUBLISHED: 0, UNPUBLISHED: 0, TRASH: 0 },
      scheduled: [],
    });
  });

  it("counts each state, including items in Trash", async () => {
    const { agent: a } = await ownerAgent();
    await createItem(a, "Draft one");
    await createItem(a, "Draft two");
    const live = await createItem(a, "Live");
    await a.post(`${CONTENT}/${live.id}/publish`).send({ revision: live.revision });
    const off = await createItem(a, "Off");
    const offLive = await a.post(`${CONTENT}/${off.id}/publish`).send({ revision: off.revision });
    await a.post(`${CONTENT}/${off.id}/unpublish`).send({ revision: offLive.body.revision });
    const gone = await createItem(a, "Gone");
    await a.post(`${CONTENT}/${gone.id}/trash`).send({ revision: gone.revision });
    const soon = await createItem(a, "Soon");
    await a
      .post(`${CONTENT}/${soon.id}/schedule`)
      .send({ revision: soon.revision, scheduledFor: new Date(Date.now() + DAY).toISOString() });

    expect((await get(a)).content.counts).toEqual({
      DRAFT: 2,
      SCHEDULED: 1,
      PUBLISHED: 1,
      UNPUBLISHED: 1,
      TRASH: 1,
    });
  });

  it("lists what is scheduled, soonest first, at most ten, with the time in UTC", async () => {
    const { agent: a } = await ownerAgent();
    const base = Date.now() + DAY;
    for (let i = 12; i >= 1; i -= 1) {
      const item = await createItem(a, `Timed ${i}`, i % 2 ? "SERVICE" : "PAGE");
      await a.post(`${CONTENT}/${item.id}/schedule`).send({
        revision: item.revision,
        scheduledFor: new Date(base + i * 3_600_000).toISOString(),
      });
    }
    const { scheduled } = (await get(a)).content;
    expect(scheduled).toHaveLength(10);
    expect(scheduled.map((s: { title: string }) => s.title)).toEqual(
      Array.from({ length: 10 }, (_, i) => `Timed ${i + 1}`),
    );
    expect(scheduled[0]).toMatchObject({ type: "SERVICE" });
    expect(scheduled[0].scheduledFor).toBe(new Date(base + 3_600_000).toISOString());
    expect(Object.keys(scheduled[0]).sort()).toEqual(["id", "scheduledFor", "title", "type"]);
  });
});

describe("alerts about security events (FR-DSH-05)", () => {
  it("has none when nothing has gone wrong", async () => {
    const { agent: a } = await ownerAgent();
    expect((await get(a)).alerts).toEqual([]);
  });

  it("reports failed sign-ins with a count and no personal detail", async () => {
    const { agent: a } = await ownerAgent();
    for (let i = 0; i < 3; i += 1) await signIn(agent(t), "wrong password entirely");
    const { alerts } = await get(a);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ id: "security.sign_in_failed", severity: "info", count: 3 });
    expect(Object.keys(alerts[0]).sort()).toEqual(["count", "id", "latestAt", "severity", "since"]);
    expect(JSON.stringify(alerts)).not.toContain(OWNER_EMAIL);
  });

  it("raises a warning when sign-in was locked, and for failed authenticator codes", async () => {
    const { agent: a, secret } = await ownerAgent();
    for (let i = 0; i < 5; i += 1) await signIn(agent(t), "wrong password entirely");
    const wrongCode = agent(t);
    await t.prisma.loginThrottle.deleteMany();
    await signIn(wrongCode);
    await wrongCode.post("/api/v1/auth/two-factor/verify-totp").send({ code: totp(secret, 0) });

    const byId = Object.fromEntries(
      (await get(a)).alerts.map((x: { id: string; severity: string; count: number }) => [x.id, x]),
    );
    expect(byId["security.account_locked"]).toMatchObject({ severity: "warning", count: 1 });
    expect(byId["security.second_factor_failed"]).toMatchObject({ severity: "warning", count: 1 });
    expect(byId["security.sign_in_failed"]).toMatchObject({ severity: "info", count: 4 });
  });

  it("reports a sign-in from a new device", async () => {
    const { agent: a, secret } = await ownerAgent();
    const phone = agent(t).set(
      "User-Agent",
      "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36",
    );
    await t.prisma.auditEntry.updateMany({
      data: { userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0 Safari/537.36" },
    });
    await signIn(phone);
    await phone.post("/api/v1/auth/two-factor/verify-totp").send({ code: totp(secret) });
    await t.auth.settle();
    const found = (await get(a)).alerts.find((x: { id: string }) => x.id === "security.new_device");
    expect(found).toMatchObject({ severity: "info", count: 1 });
  });

  it("only counts the last seven days", async () => {
    const { agent: a } = await ownerAgent();
    await signIn(agent(t), "wrong password entirely");
    expect((await get(a)).alerts).toHaveLength(1);
    await t.prisma.auditEntry.updateMany({
      where: { action: "auth.sign_in_failed" },
      data: { createdAt: new Date(Date.now() - 8 * DAY) },
    });
    expect((await get(a)).alerts).toEqual([]);
  });
});
