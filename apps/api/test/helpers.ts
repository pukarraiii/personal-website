import { createHmac } from "node:crypto";
import supertest from "supertest";
import { compose } from "../src/composition.js";
import { loadEnv } from "../src/config/env.js";
import { MemoryMailer, type Mailer } from "../src/integrations/mailer/mailer.js";
import { MemoryBlobStore } from "../src/integrations/blob/blob-store.js";
import type { Revalidator } from "../src/integrations/revalidator/revalidator.js";
import type { Clock } from "../src/lib/clock.js";
import { checkPassword } from "../src/modules/auth/password-policy.js";

export const TEST_DATABASE_URL =
  process.env["TEST_DATABASE_URL"] ??
  "postgresql://app:app_dev_password@127.0.0.1:5432/professional_app_test";

export const WEB_ORIGIN = "http://localhost:3000";
export const OWNER_EMAIL = "owner@example.test";
export const OWNER_PASSWORD = "correct horse battery staple";

export function buildApp(
  extraEnv: Record<string, string> = {},
  mailer: Mailer = new MemoryMailer(),
  extras: {
    clock?: Clock;
    afterCommit?: (tags: string[]) => void;
    revalidator?: Revalidator;
    refreshDelaysMs?: number[];
    blob?: MemoryBlobStore;
  } = {},
) {
  const env = loadEnv({
    NODE_ENV: "test",
    WEB_ORIGIN,
    DATABASE_URL: TEST_DATABASE_URL,
    REVALIDATE_SECRET: "test-revalidate-secret-value",
    BETTER_AUTH_SECRET: "test-better-auth-secret-0123456789abcdef",
    BETTER_AUTH_URL: "http://localhost:4000",
    AUTH_RATE_LIMIT_PER_MINUTE: "10000",
    MEDIA_RATE_LIMIT_PER_MINUTE: "10000",
    RESET_REQUEST_LIMIT: "10000",
    ...extraEnv,
  });
  return compose(env, { mailer, ...extras });
}
export type TestApp = ReturnType<typeof buildApp>;

export async function resetDatabase(t: TestApp) {
  await t.auth.settle(); // background alert e-mails write audit entries too
  await t.refresh.settle(); // and so do refresh calls that are still retrying
  await t.media.jobs.settle(); // and file removals that are still running
  await t.prisma.$executeRawUnsafe(
    `truncate "content_item", "content_version", "redirect", "site_setting", "media_asset", "category", "tag", "menu_entry" cascade`,
  );
  await t.prisma.$transaction([
    t.prisma.auditEntry.deleteMany(),
    t.prisma.loginThrottle.deleteMany(),
    t.prisma.verification.deleteMany(),
    t.prisma.session.deleteMany(),
    t.prisma.twoFactor.deleteMany(),
    t.prisma.account.deleteMany(),
    t.prisma.user.deleteMany(),
  ]);
}

/** Creates the Owner the same way prisma/seed.ts does. */
export async function createOwner(t: TestApp, role = "owner") {
  if (checkPassword(OWNER_PASSWORD, OWNER_EMAIL))
    throw new Error("test password rejected by policy");
  const ctx = await t.auth.$context;
  const user = await ctx.internalAdapter.createUser(
    {
      name: "Test Owner",
      email: OWNER_EMAIL,
      emailVerified: true,
      role,
    },
    { method: "admin" },
  );
  await ctx.internalAdapter.linkAccount({
    userId: user.id,
    providerId: "credential",
    accountId: user.id,
    password: await ctx.password.hash(OWNER_PASSWORD),
  });
  return user;
}

export function agent(t: TestApp) {
  return supertest.agent(t.app).set("Origin", WEB_ORIGIN);
}

export async function signIn(
  a: ReturnType<typeof agent>,
  password = OWNER_PASSWORD,
  email = OWNER_EMAIL,
) {
  return a.post("/api/v1/auth/sign-in/email").send({ email, password });
}

// RFC 6238 TOTP (SHA-1, 30 s, 6 digits) so tests can act as the authenticator app.
function base32Decode(input: string): Buffer {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const ch of input.replace(/=+$/, "").toUpperCase()) {
    bits += alphabet.indexOf(ch).toString(2).padStart(5, "0");
  }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}

export function totp(secretBase32: string, at = Date.now()): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 1000 / 30)));
  const hmac = createHmac("sha1", base32Decode(secretBase32)).update(counter).digest();
  const offset = hmac[hmac.length - 1]! & 0xf;
  const code = (hmac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return String(code).padStart(6, "0");
}

export function secretFromUri(uri: string): string {
  const secret = new URL(uri).searchParams.get("secret");
  if (!secret) throw new Error("no secret in totpURI");
  return secret;
}

/** Signs in and enrols the authenticator app. Returns the agent (signed in) and the secret. */
export async function signedInOwner(t: TestApp) {
  const a = agent(t);
  const first = await signIn(a);
  if (first.status !== 200)
    throw new Error(`sign-in failed: ${first.status} ${JSON.stringify(first.body)}`);
  const enable = await a.post("/api/v1/auth/two-factor/enable").send({ password: OWNER_PASSWORD });
  if (enable.status !== 200)
    throw new Error(`enable failed: ${enable.status} ${JSON.stringify(enable.body)}`);
  const secret = secretFromUri(enable.body.totpURI as string);
  const verify = await a.post("/api/v1/auth/two-factor/verify-totp").send({ code: totp(secret) });
  if (verify.status !== 200)
    throw new Error(`verify failed: ${verify.status} ${JSON.stringify(verify.body)}`);
  return { agent: a, secret, backupCodes: enable.body.backupCodes as string[] };
}

/** A clock the test moves by hand. */
export class FakeClock implements Clock {
  constructor(private current = new Date("2026-12-30T10:00:00.000Z")) {}
  now(): Date {
    return new Date(this.current);
  }
  set(date: Date) {
    this.current = new Date(date);
  }
  advance(ms: number) {
    this.current = new Date(this.current.getTime() + ms);
  }
}
