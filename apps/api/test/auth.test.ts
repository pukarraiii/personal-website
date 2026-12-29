import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AUTH_POLICY } from "../src/config/policy.js";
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

let t: TestApp;
beforeAll(() => {
  t = buildApp();
});
afterAll(async () => {
  await t.prisma.$disconnect();
});
beforeEach(async () => {
  await resetDatabase(t);
});

describe("access control (FR-ACC-02..04)", () => {
  it("refuses every admin route without a session, with one identical answer", async () => {
    const a = agent(t);
    const results = await Promise.all([
      a.get("/api/v1/admin/account/me"),
      a.get("/api/v1/admin/audit"),
      a.get("/api/v1/admin/unknown-thing"),
    ]);
    for (const r of results) {
      expect(r.status).toBe(401);
      expect(r.body.error.code).toBe("unauthenticated");
    }
  });

  it("refuses a signed-in session until the second factor is enrolled (FR-AUT-01)", async () => {
    await createOwner(t);
    const a = agent(t);
    expect((await signIn(a)).status).toBe(200);
    const me = await a.get("/api/v1/admin/account/me");
    expect(me.status).toBe(403);
    expect(me.body.error.code).toBe("second_factor_required");
  });

  it("allows the Owner after enrolment and returns only safe fields", async () => {
    await createOwner(t);
    const { agent: a } = await signedInOwner(t);
    const me = await a.get("/api/v1/admin/account/me");
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe(OWNER_EMAIL);
    expect(me.body.user.role).toBe("owner");
    expect(me.body.permissions).toContain("audit:read");
    expect(JSON.stringify(me.body)).not.toMatch(/password|secret|token/i);
  });

  it("denies a role that lacks the permission (deny by default, FR-ACC-03)", async () => {
    await createOwner(t, "someone-else");
    const { agent: a } = await signedInOwner(t);
    const res = await a.get("/api/v1/admin/audit");
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("forbidden");
  });
});

describe("sign-in (FR-AUT-01, 02, 10, 17)", () => {
  it("has no public registration", async () => {
    const res = await agent(t)
      .post("/api/v1/auth/sign-up/email")
      .send({ email: "someone@example.test", password: "a-long-enough-password", name: "X" });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(await t.prisma.user.count()).toBe(0);
  });

  it("requires the authenticator code after the password once enrolled", async () => {
    await createOwner(t);
    const { secret } = await signedInOwner(t);
    const fresh = agent(t);
    const step1 = await signIn(fresh);
    expect(step1.status).toBe(200);
    expect(step1.body.twoFactorRedirect).toBe(true);
    expect((await fresh.get("/api/v1/admin/account/me")).status).toBe(401);

    const bad = await fresh.post("/api/v1/auth/two-factor/verify-totp").send({ code: "000000" });
    expect(bad.status).toBeGreaterThanOrEqual(400);
    const good = await fresh
      .post("/api/v1/auth/two-factor/verify-totp")
      .send({ code: totp(secret) });
    expect(good.status).toBe(200);
    expect((await fresh.get("/api/v1/admin/account/me")).status).toBe(200);
  });

  it("gives the same answer for a wrong password and an unknown e-mail", async () => {
    await createOwner(t);
    const wrongPassword = await signIn(agent(t), "wrong password entirely");
    const unknownEmail = await signIn(agent(t), OWNER_PASSWORD, "nobody@example.test");
    expect(wrongPassword.status).toBe(unknownEmail.status);
    expect(wrongPassword.body.message).toBe(unknownEmail.body.message);
  });

  it("locks sign-in after repeated failures, even for the right password (FR-AUT-09)", async () => {
    await createOwner(t);
    for (let i = 0; i < AUTH_POLICY.maxFailedSignIns; i++) {
      expect((await signIn(agent(t), "wrong password entirely")).status).toBeGreaterThanOrEqual(
        400,
      );
    }
    const locked = await signIn(agent(t), OWNER_PASSWORD);
    expect(locked.status).toBe(429);
    const audit = await t.prisma.auditEntry.findMany({ select: { action: true } });
    expect(audit.map((a) => a.action)).toContain("auth.account_locked");
  });

  it("locks an unknown e-mail the same way, so lock state never reveals accounts (FR-AUT-10)", async () => {
    for (let i = 0; i < AUTH_POLICY.maxFailedSignIns; i++) {
      await signIn(agent(t), "wrong password entirely", "ghost@example.test");
    }
    const res = await signIn(agent(t), "wrong password entirely", "ghost@example.test");
    expect(res.status).toBe(429);
  });

  it("clears the failure count after a successful password step", async () => {
    await createOwner(t);
    for (let i = 0; i < AUTH_POLICY.maxFailedSignIns - 1; i++) {
      await signIn(agent(t), "wrong password entirely");
    }
    expect((await signIn(agent(t))).status).toBe(200);
    expect((await signIn(agent(t), "wrong password entirely")).status).toBe(401);
    expect((await signIn(agent(t))).status).toBe(200);
  });
});

describe("sessions (FR-AUT-13)", () => {
  it("ends a session 12 hours after sign-in, however active it is", async () => {
    await createOwner(t);
    const { agent: a } = await signedInOwner(t);
    expect((await a.get("/api/v1/admin/account/me")).status).toBe(200);
    const old = new Date(Date.now() - (AUTH_POLICY.sessionMaxSeconds + 60) * 1000);
    await t.prisma.session.updateMany({ data: { createdAt: old } });
    expect((await a.get("/api/v1/admin/account/me")).status).toBe(401);
  });

  it("ends a session after the idle timeout", async () => {
    await createOwner(t);
    const { agent: a } = await signedInOwner(t);
    await t.prisma.session.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await a.get("/api/v1/admin/account/me")).status).toBe(401);
  });

  it("signs out for real: the old cookie stops working", async () => {
    await createOwner(t);
    const { agent: a } = await signedInOwner(t);
    expect((await a.post("/api/v1/auth/sign-out").send({})).status).toBe(200);
    expect((await a.get("/api/v1/admin/account/me")).status).toBe(401);
  });
});

describe("audit (AUD)", () => {
  it("records sign-in events without secrets", async () => {
    await createOwner(t);
    await signIn(agent(t), "wrong password entirely");
    const { agent: a } = await signedInOwner(t);
    const res = await a.get("/api/v1/admin/audit");
    expect(res.status).toBe(200);
    const actions = (res.body.entries as { action: string }[]).map((e) => e.action);
    expect(actions).toContain("auth.sign_in_failed");
    expect(actions).toContain("auth.sign_in");
    expect(JSON.stringify(res.body)).not.toContain(OWNER_PASSWORD);
  });

  it("bounds and validates the audit query", async () => {
    await createOwner(t);
    const { agent: a } = await signedInOwner(t);
    expect((await a.get("/api/v1/admin/audit?limit=100000")).status).toBe(400);
    expect((await a.get("/api/v1/admin/audit?limit=abc")).status).toBe(400);
  });
});

describe("audit log filters and integrity (FR-AUD-02, FR-AUD-05)", () => {
  it("filters by action, outcome and time, and rejects unknown query fields", async () => {
    await createOwner(t);
    await signIn(agent(t), "wrong password entirely");
    const { agent: a } = await signedInOwner(t);

    const failed = await a.get("/api/v1/admin/audit?outcome=failure");
    expect(failed.status).toBe(200);
    const failedEntries = failed.body.entries as { action: string; outcome: string }[];
    expect(failedEntries.length).toBeGreaterThan(0);
    expect(failedEntries.every((e) => e.outcome === "failure")).toBe(true);

    const byAction = await a.get("/api/v1/admin/audit?action=auth.sign_in");
    expect(
      (byAction.body.entries as { action: string }[]).every((e) => e.action === "auth.sign_in"),
    ).toBe(true);

    const future = new Date(Date.now() + 60_000).toISOString();
    const none = await a.get(`/api/v1/admin/audit?from=${encodeURIComponent(future)}`);
    expect(none.body.entries).toHaveLength(0);

    expect((await a.get("/api/v1/admin/audit?outcome=maybe")).status).toBe(400);
    expect(
      (await a.get("/api/v1/admin/audit?action=" + encodeURIComponent("x; drop"))).status,
    ).toBe(400);
    expect((await a.get("/api/v1/admin/audit?unknown=1")).status).toBe(400);
  });

  it("offers no way to change or remove entries (FR-AUD-02)", async () => {
    await createOwner(t);
    const { agent: a } = await signedInOwner(t);
    const before = await t.prisma.auditEntry.count();
    for (const method of ["post", "put", "patch", "delete"] as const) {
      const res = await a[method]("/api/v1/admin/audit");
      expect(res.status).toBe(404);
      const one = await a[method]("/api/v1/admin/audit/some-id");
      expect(one.status).toBe(404);
    }
    expect(await t.prisma.auditEntry.count()).toBe(before);
  });
});
