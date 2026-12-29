import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryMailer } from "../src/integrations/mailer/mailer.js";
import {
  agent,
  buildApp,
  createOwner,
  OWNER_EMAIL,
  OWNER_PASSWORD,
  resetDatabase,
  signedInOwner,
  signIn,
  totp,
  type TestApp,
} from "./helpers.js";

const CHROME_WIN =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
const FIREFOX_LINUX = "Mozilla/5.0 (X11; Linux x86_64; rv:131.0) Gecko/20100101 Firefox/131.0";

let mailer: MemoryMailer;
let t: TestApp;
beforeAll(() => {
  mailer = new MemoryMailer();
  t = buildApp({}, mailer);
});
afterAll(async () => {
  await t.prisma.$disconnect();
});
beforeEach(async () => {
  await resetDatabase(t);
  mailer.sent.length = 0;
});

const subjects = () => mailer.sent.map((m) => m.subject);

/** Signs in with a code from the authenticator, as a browser with this user agent. */
async function signInAs(userAgent: string, secret: string) {
  const a = agent(t).set("User-Agent", userAgent);
  const first = await signIn(a);
  expect(first.body.twoFactorRedirect).toBe(true);
  const done = await a.post("/api/v1/auth/two-factor/verify-totp").send({ code: totp(secret) });
  expect(done.status).toBe(200);
  return a;
}

describe("active sessions (FR-AUT-14)", () => {
  it("lists sessions without any token, marks the current one and names the device", async () => {
    await createOwner(t);
    const { agent: a } = await signedInOwner(t);
    const res = await a.get("/api/v1/admin/account/sessions").set("User-Agent", CHROME_WIN);
    expect(res.status).toBe(200);
    expect(res.body.sessions).toHaveLength(1);
    expect(res.body.sessions[0].current).toBe(true);
    expect(JSON.stringify(res.body)).not.toMatch(/token/i);
  });

  it("ends one other session by id, and refuses the current one", async () => {
    await createOwner(t);
    const first = await signedInOwner(t);
    const other = await signInAs(FIREFOX_LINUX, first.secret);

    const list = await first.agent.get("/api/v1/admin/account/sessions");
    expect(list.body.sessions).toHaveLength(2);
    const otherRow = list.body.sessions.find((s: { current: boolean }) => !s.current);
    const currentRow = list.body.sessions.find((s: { current: boolean }) => s.current);
    expect(otherRow.device).toBe("Firefox on Linux");

    const refused = await first.agent.post(
      `/api/v1/admin/account/sessions/${currentRow.id}/revoke`,
    );
    expect(refused.status).toBe(400);

    const ended = await first.agent.post(`/api/v1/admin/account/sessions/${otherRow.id}/revoke`);
    expect(ended.status).toBe(204);
    expect((await other.get("/api/v1/admin/account/me")).status).toBe(401);
    expect((await first.agent.get("/api/v1/admin/account/me")).status).toBe(200);
  });

  it("ends every other session at once and keeps this one", async () => {
    await createOwner(t);
    const first = await signedInOwner(t);
    const second = await signInAs(FIREFOX_LINUX, first.secret);
    const third = await signInAs(CHROME_WIN, first.secret);

    const res = await first.agent.post("/api/v1/admin/account/sessions/revoke-others");
    expect(res.status).toBe(200);
    expect(res.body.ended).toBe(2);
    expect((await second.get("/api/v1/admin/account/me")).status).toBe(401);
    expect((await third.get("/api/v1/admin/account/me")).status).toBe(401);
    expect((await first.agent.get("/api/v1/admin/account/me")).status).toBe(200);
  });

  it("answers 404 for an unknown id and never touches another user's session", async () => {
    await createOwner(t);
    const { agent: a } = await signedInOwner(t);
    const ctx = await t.auth.$context;
    const stranger = await ctx.internalAdapter.createUser(
      { name: "Someone", email: "someone@example.test", emailVerified: true },
      { method: "admin" },
    );
    const theirs = await ctx.internalAdapter.createSession(stranger.id);

    expect((await a.post("/api/v1/admin/account/sessions/does-not-exist/revoke")).status).toBe(404);
    expect((await a.post(`/api/v1/admin/account/sessions/${theirs.id}/revoke`)).status).toBe(404);
    expect(await t.prisma.session.count({ where: { id: theirs.id } })).toBe(1);
    const others = await a.post("/api/v1/admin/account/sessions/revoke-others");
    expect(others.body.ended).toBe(0);
    expect(await t.prisma.session.count({ where: { id: theirs.id } })).toBe(1);
  });

  it("refuses session routes without a session", async () => {
    expect((await agent(t).get("/api/v1/admin/account/sessions")).status).toBe(401);
    expect((await agent(t).post("/api/v1/admin/account/sessions/revoke-others")).status).toBe(401);
  });
});

describe("security alert e-mails (FR-AUT-16)", () => {
  it("says the authenticator was turned on, and sends no new-device alert for it", async () => {
    await createOwner(t);
    await signedInOwner(t);
    await vi.waitFor(() => expect(subjects()).toContain("Your sign-in security changed"));
    expect(mailer.sent[0]!.to).toBe(OWNER_EMAIL);
    expect(mailer.sent[0]!.text).toContain("turned on");
    expect(subjects()).not.toContain("New sign-in to your dashboard");
  });

  it("alerts on a sign-in from a browser and system not seen before, but not a known one", async () => {
    await createOwner(t);
    const first = await signedInOwner(t);
    await t.prisma.auditEntry.updateMany({ data: { userAgent: CHROME_WIN } });
    mailer.sent.length = 0;

    await signInAs(CHROME_WIN, first.secret);
    await new Promise((r) => setTimeout(r, 200));
    expect(subjects()).not.toContain("New sign-in to your dashboard");

    await signInAs(FIREFOX_LINUX, first.secret);
    await vi.waitFor(() => expect(subjects()).toContain("New sign-in to your dashboard"));
    const alert = mailer.sent.find((m) => m.subject === "New sign-in to your dashboard")!;
    expect(alert.text).toContain("Firefox on Linux");
    expect(alert.text).toContain("Asia/Kathmandu");
  });

  it("alerts when the password changes, without repeating it", async () => {
    await createOwner(t);
    const { agent: a } = await signedInOwner(t);
    mailer.sent.length = 0;
    const next = "a different long passphrase 2026";
    await a
      .post("/api/v1/auth/change-password")
      .send({ currentPassword: OWNER_PASSWORD, newPassword: next });
    await vi.waitFor(() => expect(subjects()).toContain("Your password was changed"));
    expect(JSON.stringify(mailer.sent)).not.toContain(next);
  });

  it("alerts when recovery codes are replaced or the authenticator is turned off", async () => {
    await createOwner(t);
    const { agent: a } = await signedInOwner(t);
    mailer.sent.length = 0;
    await a
      .post("/api/v1/auth/two-factor/generate-backup-codes")
      .send({ password: OWNER_PASSWORD });
    await vi.waitFor(() =>
      expect(mailer.sent.some((m) => m.text.includes("recovery codes"))).toBe(true),
    );
    await a.post("/api/v1/auth/two-factor/disable").send({ password: OWNER_PASSWORD });
    await vi.waitFor(() =>
      expect(mailer.sent.some((m) => m.text.includes("turned off"))).toBe(true),
    );
  });

  it("alerts when repeated failures lock a real account, and records it", async () => {
    await createOwner(t);
    for (let i = 0; i < 5; i += 1) await signIn(agent(t), "wrong password entirely");
    await vi.waitFor(() => expect(subjects()).toContain("Sign-in was locked"));
    await t.auth.settle();
    expect(mailer.sent[0]!.to).toBe(OWNER_EMAIL);
    const actions = (await t.prisma.auditEntry.findMany()).map((e) => e.action);
    expect(actions).toContain("auth.account_locked");
    expect(actions).toContain("auth.alert_sent");
  });

  it("locks an unknown e-mail exactly the same way but sends nothing (FR-AUT-10)", async () => {
    await createOwner(t);
    const answers: number[] = [];
    for (let i = 0; i < 6; i += 1) {
      answers.push(
        (await signIn(agent(t), "wrong password entirely", "nobody@example.test")).status,
      );
    }
    expect(answers.slice(0, 5)).toEqual([401, 401, 401, 401, 401]);
    expect(answers[5]).toBe(429);
    await new Promise((r) => setTimeout(r, 200));
    expect(mailer.sent).toHaveLength(0);
  });
});

describe("recovery codes (FR-AUT-04)", () => {
  async function signInWithCode(code: string) {
    const a = agent(t);
    await signIn(a);
    const res = await a.post("/api/v1/auth/two-factor/verify-backup-code").send({ code });
    return { a, res };
  }

  it("signs in once with a recovery code and refuses the same code again", async () => {
    await createOwner(t);
    const { backupCodes } = await signedInOwner(t);
    const code = backupCodes[0]!;

    const first = await signInWithCode(code);
    expect(first.res.status).toBe(200);
    expect((await first.a.get("/api/v1/admin/account/me")).status).toBe(200);

    const again = await signInWithCode(code);
    expect(again.res.status).not.toBe(200);
    expect((await again.a.get("/api/v1/admin/account/me")).status).toBe(401);
  });

  it("stops the old codes working once new ones are issued", async () => {
    await createOwner(t);
    const { agent: a, backupCodes } = await signedInOwner(t);
    const replaced = await a
      .post("/api/v1/auth/two-factor/generate-backup-codes")
      .send({ password: OWNER_PASSWORD });
    expect(replaced.status).toBe(200);
    const fresh = replaced.body.backupCodes as string[];
    expect(fresh).toHaveLength(backupCodes.length);

    expect((await signInWithCode(backupCodes[1]!)).res.status).not.toBe(200);
    expect((await signInWithCode(fresh[0]!)).res.status).toBe(200);
  });

  it("locks the second factor after repeated wrong codes, even for a right one", async () => {
    await createOwner(t);
    const { backupCodes } = await signedInOwner(t);
    const a = agent(t);
    await signIn(a);
    for (let i = 0; i < 6; i += 1) {
      await a.post("/api/v1/auth/two-factor/verify-backup-code").send({ code: "wrong-wrong" });
    }
    const right = await a
      .post("/api/v1/auth/two-factor/verify-backup-code")
      .send({ code: backupCodes[2]! });
    expect(right.status).not.toBe(200);
  });
});
