import supertest from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  agent,
  buildApp,
  createOwner,
  OWNER_PASSWORD,
  resetDatabase,
  signedInOwner,
  signIn,
  totp,
  WEB_ORIGIN,
  type TestApp,
} from "./helpers.js";

const NEW_PASSWORD = "a different long passphrase 2026";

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

/** Pretend the Owner signed in 10 minutes ago (older than the fresh sign-in window). */
async function makeStale() {
  await t.prisma.session.updateMany({ data: { createdAt: new Date(Date.now() - 10 * 60 * 1000) } });
}

describe("fresh sign-in before sensitive changes (FR-AUT-15)", () => {
  const gated = [
    [
      "/api/v1/auth/change-password",
      { currentPassword: OWNER_PASSWORD, newPassword: NEW_PASSWORD },
    ],
    ["/api/v1/auth/two-factor/enable", { password: OWNER_PASSWORD }],
    ["/api/v1/auth/two-factor/disable", { password: OWNER_PASSWORD }],
    ["/api/v1/auth/two-factor/generate-backup-codes", { password: OWNER_PASSWORD }],
  ] as const;

  for (const [path, body] of gated) {
    it(`refuses an older session on ${path.replace("/api/v1/auth", "")}`, async () => {
      await createOwner(t);
      const { agent: a } = await signedInOwner(t);
      await makeStale();
      const res = await a.post(path).send(body);
      expect(res.status).toBe(403);
      expect(res.body.code).toBe("REAUTHENTICATION_REQUIRED");
    });
  }

  it("allows the same routes right after signing in", async () => {
    await createOwner(t);
    const { agent: a } = await signedInOwner(t);
    const codes = await a
      .post("/api/v1/auth/two-factor/generate-backup-codes")
      .send({ password: OWNER_PASSWORD });
    expect(codes.status).toBe(200);
    const changed = await a
      .post("/api/v1/auth/change-password")
      .send({ currentPassword: OWNER_PASSWORD, newPassword: NEW_PASSWORD });
    expect(changed.status).toBe(200);
  });

  it("asks for a new sign-in, and signing in again makes the session fresh", async () => {
    await createOwner(t);
    const { agent: a, secret } = await signedInOwner(t);
    await makeStale();
    const body = { currentPassword: OWNER_PASSWORD, newPassword: NEW_PASSWORD };
    expect((await a.post("/api/v1/auth/change-password").send(body)).status).toBe(403);

    const again = await signIn(a);
    expect(again.body.twoFactorRedirect).toBe(true);
    expect(
      (await a.post("/api/v1/auth/two-factor/verify-totp").send({ code: totp(secret) })).status,
    ).toBe(200);
    expect((await a.post("/api/v1/auth/change-password").send(body)).status).toBe(200);
  });

  it("gives an unauthenticated caller the route's own 401, not the re-sign-in message", async () => {
    await createOwner(t);
    const res = await agent(t)
      .post("/api/v1/auth/change-password")
      .send({ currentPassword: OWNER_PASSWORD, newPassword: NEW_PASSWORD });
    expect(res.status).toBe(401);
  });
});

describe("password change ends other sessions (FR-AUT-12)", () => {
  it("signs out every other device even if the client does not ask for it", async () => {
    await createOwner(t);
    const first = await signedInOwner(t);

    const other = agent(t);
    await signIn(other);
    await other.post("/api/v1/auth/two-factor/verify-totp").send({ code: totp(first.secret) });
    expect((await other.get("/api/v1/admin/account/me")).status).toBe(200);

    const res = await first.agent.post("/api/v1/auth/change-password").send({
      currentPassword: OWNER_PASSWORD,
      newPassword: NEW_PASSWORD,
      revokeOtherSessions: false,
    });
    expect(res.status).toBe(200);

    expect((await other.get("/api/v1/admin/account/me")).status).toBe(401);
    expect((await first.agent.get("/api/v1/admin/account/me")).status).toBe(200);
  });

  it("applies the password policy with the signed-in e-mail name", async () => {
    await createOwner(t);
    const { agent: a } = await signedInOwner(t);
    for (const weak of ["short", "password1234", "owner is my name"]) {
      const res = await a
        .post("/api/v1/auth/change-password")
        .send({ currentPassword: OWNER_PASSWORD, newPassword: weak });
      expect(res.status).toBe(400);
    }
  });
});

describe("only the website may change things (FR-ACC-05)", () => {
  it("refuses a state-changing admin request from another origin, before anything else", async () => {
    await createOwner(t);
    const { agent: a } = await signedInOwner(t);
    const res = await a.post("/api/v1/admin/anything").set("Origin", "https://evil.example");
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("untrusted_origin");
  });

  it("refuses one with no origin at all", async () => {
    const res = await supertest(t.app).post("/api/v1/admin/anything");
    expect(res.status).toBe(403);
  });

  it("lets the website's own requests through to the normal checks", async () => {
    const res = await agent(t).post("/api/v1/admin/anything");
    expect(res.status).toBe(401);
    await createOwner(t);
    const { agent: signedIn } = await signedInOwner(t);
    expect((await signedIn.post("/api/v1/admin/anything")).status).toBe(404);
    expect(WEB_ORIGIN).toBe("http://localhost:3000");
  });

  it("never lets GET read admin data without a session, for any method", async () => {
    for (const method of ["get", "post", "put", "patch", "delete"] as const) {
      const res = await agent(t)[method]("/api/v1/admin/audit");
      expect(res.status).toBe(401);
    }
  });
});
