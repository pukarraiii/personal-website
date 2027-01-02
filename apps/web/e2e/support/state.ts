import { execSync } from "node:child_process";
import { request } from "@playwright/test";
import pg from "pg";
import { API_ENV, API_URL, E2E_DATABASE_URL, MAIL_API, OWNER, REPO_ROOT, WEB_URL } from "./env";
import { totp } from "./totp";

async function withDb<T>(work: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: E2E_DATABASE_URL });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

/**
 * Empties the public site's cached answers, like the API does after a change. Emptying the tables
 * does not tell the web app, so a test that reads public pages calls this after `resetOwner`.
 */
export async function clearPublicCache(): Promise<void> {
  // A kept-open connection from an earlier call can be reset by the server: try again.
  let failure = "no answer";
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      const res = await fetch(`${WEB_URL}/api/revalidate`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${API_ENV.REVALIDATE_SECRET}`,
          connection: "close",
        },
        body: JSON.stringify({ tags: ["content", "settings", "menus", "media", "taxonomy"] }),
      });
      if (res.ok) return;
      failure = `status ${res.status}`;
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error);
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`Could not clear the public cache (${failure}).`);
}

/** Empties every table, the mail inbox, and seeds the one Owner (the real seed script). */
export async function resetOwner(): Promise<void> {
  await withDb((db) =>
    db.query(
      `truncate "session", "twoFactor", "account", "verification", "login_throttle", "audit_entry", "user", "content_item", "content_version", "redirect", "site_setting", "media_asset", "category", "tag", "menu_entry" cascade`,
    ),
  );
  await clearMail();
  execSync("pnpm --filter @app/api db:seed", {
    cwd: REPO_ROOT,
    stdio: "pipe",
    env: { ...process.env, ...API_ENV },
  });
}

export interface EnrolledOwner {
  secret: string;
  recoveryCodes: string[];
}

/** Enrols the authenticator the way the Set-up screen does, through the API. */
export async function enrolAuthenticator(password = OWNER.password): Promise<EnrolledOwner> {
  const api = await request.newContext({ baseURL: API_URL, extraHTTPHeaders: { Origin: WEB_URL } });
  try {
    const signIn = await api.post("/api/v1/auth/sign-in/email", {
      data: { email: OWNER.email, password },
    });
    if (!signIn.ok()) throw new Error(`sign-in failed: ${signIn.status()}`);
    const enable = await api.post("/api/v1/auth/two-factor/enable", { data: { password } });
    if (!enable.ok()) throw new Error(`enable failed: ${enable.status()}`);
    const body = (await enable.json()) as { totpURI: string; backupCodes: string[] };
    const secret = new URL(body.totpURI).searchParams.get("secret");
    if (!secret) throw new Error("no secret in totpURI");
    const verify = await api.post("/api/v1/auth/two-factor/verify-totp", {
      data: { code: totp(secret) },
    });
    if (!verify.ok()) throw new Error(`verify failed: ${verify.status()}`);
    return { secret, recoveryCodes: body.backupCodes };
  } finally {
    await api.dispose();
  }
}

/** Pretends every session was created 10 minutes ago (older than the fresh sign-in window). */
export async function makeSessionsStale(): Promise<void> {
  await withDb((db) =>
    db.query(`update "session" set "createdAt" = now() - interval '10 minutes'`),
  );
}

/** Ends every session on the server side, as if it had gone unused for too long. */
export async function expireSessions(): Promise<void> {
  await withDb((db) => db.query(`update "session" set "expiresAt" = now() - interval '1 minute'`));
}

export async function clearMail(): Promise<void> {
  await fetch(`${MAIL_API}/messages`, { method: "DELETE" });
}

/** Waits for an e-mail with this subject and returns its plain text. */
export async function waitForMail(subject: string, timeoutMs = 10_000): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const list = (await (await fetch(`${MAIL_API}/messages`)).json()) as {
      messages: { ID: string; Subject: string }[];
    };
    const found = list.messages.find((m) => m.Subject === subject);
    if (found) {
      const full = (await (await fetch(`${MAIL_API}/message/${found.ID}`)).json()) as {
        Text: string;
      };
      return full.Text;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`No e-mail with the subject "${subject}" arrived.`);
}
