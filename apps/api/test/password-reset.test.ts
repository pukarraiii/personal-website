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
  WEB_ORIGIN,
  type TestApp,
} from "./helpers.js";

const NEW_PASSWORD = "a different long passphrase 2026";
const RESET_PAGE = `${WEB_ORIGIN}/reset-password`;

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

async function requestReset(email: string) {
  return agent(t)
    .post("/api/v1/auth/request-password-reset")
    .send({ email, redirectTo: RESET_PAGE });
}

/** Reads the link from the e-mail, follows it the way a browser would, returns the token. */
async function tokenFromEmail(): Promise<string> {
  await vi.waitFor(() =>
    expect(mailer.sent.some((m) => /Reset your password/.test(m.subject))).toBe(true),
  );
  const reset = mailer.sent.find((m) => /Reset your password/.test(m.subject))!;
  const url = /https?:\/\/\S+/.exec(reset.text)![0];
  const path = new URL(url).pathname + new URL(url).search;
  const hop = await agent(t).get(path);
  expect(hop.status).toBe(302);
  const target = new URL(hop.headers["location"] as string);
  expect(`${target.origin}${target.pathname}`).toBe(RESET_PAGE);
  return target.searchParams.get("token")!;
}

describe("password reset (FR-AUT-11, FR-AUT-12)", () => {
  it("e-mails a link for a known address", async () => {
    await createOwner(t);
    const res = await requestReset(OWNER_EMAIL);
    expect(res.status).toBe(200);
    await vi.waitFor(() => expect(mailer.sent).toHaveLength(1));
    expect(mailer.sent[0]!.to).toBe(OWNER_EMAIL);
    expect(mailer.sent[0]!.text).toContain("30 minutes");
  });

  it("answers an unknown address exactly like a known one and sends nothing (FR-AUT-10)", async () => {
    await createOwner(t);
    const known = await requestReset(OWNER_EMAIL);
    const unknown = await requestReset("nobody@example.test");
    expect(unknown.status).toBe(known.status);
    expect(unknown.body).toEqual(known.body);
    await vi.waitFor(() => expect(mailer.sent).toHaveLength(1));
  });

  it("resets the password once, then the link is dead", async () => {
    await createOwner(t);
    await requestReset(OWNER_EMAIL);
    const token = await tokenFromEmail();

    const done = await agent(t)
      .post("/api/v1/auth/reset-password")
      .send({ token, newPassword: NEW_PASSWORD });
    expect(done.status).toBe(200);

    const again = await agent(t)
      .post("/api/v1/auth/reset-password")
      .send({ token, newPassword: "yet another long passphrase 3" });
    expect(again.status).toBe(400);

    expect((await signIn(agent(t), OWNER_PASSWORD)).status).toBe(401);
    expect((await signIn(agent(t), NEW_PASSWORD)).status).toBe(200);
  });

  it("does not sign anyone in, and sign-in still asks for the authenticator code", async () => {
    await createOwner(t);
    await signedInOwner(t); // enrols the authenticator
    await requestReset(OWNER_EMAIL);
    const token = await tokenFromEmail();
    const a = agent(t);
    const done = await a
      .post("/api/v1/auth/reset-password")
      .send({ token, newPassword: NEW_PASSWORD });
    expect(done.status).toBe(200);
    expect(done.headers["set-cookie"]).toBeUndefined();

    const next = await signIn(a, NEW_PASSWORD);
    expect(next.body.twoFactorRedirect).toBe(true);
    expect((await a.get("/api/v1/admin/account/me")).status).toBe(401);
  });

  it("ends every other session (FR-AUT-12)", async () => {
    await createOwner(t);
    const { agent: signedIn } = await signedInOwner(t);
    expect((await signedIn.get("/api/v1/admin/account/me")).status).toBe(200);

    await requestReset(OWNER_EMAIL);
    const token = await tokenFromEmail();
    await agent(t).post("/api/v1/auth/reset-password").send({ token, newPassword: NEW_PASSWORD });

    expect((await signedIn.get("/api/v1/admin/account/me")).status).toBe(401);
  });

  it("e-mails an alert after the password changes and records the audit trail", async () => {
    await createOwner(t);
    await requestReset(OWNER_EMAIL);
    const token = await tokenFromEmail();
    await agent(t).post("/api/v1/auth/reset-password").send({ token, newPassword: NEW_PASSWORD });

    await vi.waitFor(() => expect(mailer.sent).toHaveLength(2));
    expect(mailer.sent[1]!.subject).toMatch(/changed/i);
    expect(mailer.sent[1]!.text).not.toContain(NEW_PASSWORD);

    const actions = (await t.prisma.auditEntry.findMany()).map((e) => e.action);
    expect(actions).toContain("auth.password_reset_requested");
    expect(actions).toContain("auth.password_reset");
    expect(JSON.stringify(await t.prisma.auditEntry.findMany())).not.toContain(token);
  });

  it("refuses an expired link", async () => {
    await createOwner(t);
    await requestReset(OWNER_EMAIL);
    const token = await tokenFromEmail();
    await t.prisma.verification.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });

    const res = await agent(t)
      .post("/api/v1/auth/reset-password")
      .send({ token, newPassword: NEW_PASSWORD });
    expect(res.status).toBe(400);
    expect((await signIn(agent(t), OWNER_PASSWORD)).status).toBe(200);
  });

  it("applies the password policy to the new password (FR-AUT-05, 06)", async () => {
    await createOwner(t);
    await requestReset(OWNER_EMAIL);
    const token = await tokenFromEmail();
    for (const weak of ["short", "password1234", `${OWNER_EMAIL.split("@")[0]} is my name`]) {
      const res = await agent(t)
        .post("/api/v1/auth/reset-password")
        .send({ token, newPassword: weak });
      expect(res.status).toBe(400);
    }
    expect((await signIn(agent(t), OWNER_PASSWORD)).status).toBe(200);
  });

  it("will not redirect the link to another website", async () => {
    await createOwner(t);
    const res = await agent(t)
      .post("/api/v1/auth/request-password-reset")
      .send({ email: OWNER_EMAIL, redirectTo: "https://evil.example/reset" });
    expect(res.status).toBe(403);
    expect(mailer.sent).toHaveLength(0);
  });
});

describe("reset request limit", () => {
  it("returns 429 after the configured number of requests", async () => {
    const limited = buildApp({ RESET_REQUEST_LIMIT: "2" }, new MemoryMailer());
    try {
      const a = agent(limited);
      const send = () =>
        a.post("/api/v1/auth/request-password-reset").send({ email: "x@example.test" });
      expect((await send()).status).toBe(200);
      expect((await send()).status).toBe(200);
      expect((await send()).status).toBe(429);
    } finally {
      await limited.prisma.$disconnect();
    }
  });
});
