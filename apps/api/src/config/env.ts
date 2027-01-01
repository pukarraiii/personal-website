import { z } from "zod";
import { MEDIA_POLICY } from "./media.js";

// The only place that reads process.env (apps/api/CLAUDE.md). Fails fast on bad config.
const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  WEB_ORIGIN: z.string().url(),
  DATABASE_URL: z.string().url(),
  REVALIDATE_SECRET: z.string().min(16),
  BETTER_AUTH_SECRET: z.string().min(32),
  BETTER_AUTH_URL: z.string().url(),
  /** Set (e.g. ".pukarman.com.np") so the session cookie is shared with the web app on the same site. */
  COOKIE_DOMAIN: z.string().optional(),
  /** Used by the seed script only. */
  OWNER_NAME: z.string().min(1).optional(),
  OWNER_EMAIL: z.string().email().optional(),
  OWNER_PASSWORD: z.string().optional(),
  /** NFR-SEC-08: requests per minute per IP on sign-in and recovery routes. */
  AUTH_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).default(30),
  /** Every request from one address per minute, whatever it is for. The default is the production value. */
  RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).default(300),
  /** Uploads, replacements, edits and deletes per minute from one address (see MEDIA_POLICY). */
  MEDIA_RATE_LIMIT_PER_MINUTE: z.coerce
    .number()
    .int()
    .min(1)
    .default(MEDIA_POLICY.uploadsPerMinute),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().optional(),
  /** OI-07: the sender address is not decided yet. Required in production, placeholder in dev. */
  MAIL_FROM: z.string().min(3).optional(),
  /** Where the web app's refresh route is (NFR-PER-07). Required in production; REVALIDATE_SECRET signs the call. */
  REVALIDATE_URL: z.string().url().optional(),
  /** Media storage (Vercel Blob). Required in production; development uses a local folder without it. */
  BLOB_READ_WRITE_TOKEN: z.string().min(1).optional(),
  /** Development only: where uploaded files are kept when there is no token. */
  MEDIA_LOCAL_DIR: z.string().min(1).optional(),
  /** FR-AUT-11 (proposed): reset requests per IP per window; see AUTH_POLICY. */
  RESET_REQUEST_LIMIT: z.coerce.number().int().min(1).optional(),
});

export type Env = z.infer<typeof schema>;

/** Dev-only placeholder sender (OI-07). Never used in production: loadEnv refuses to start. */
export const DEV_MAIL_FROM = "Tarakhuk Pukar <no-reply@example.test>";

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = schema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues
      .map((i) => `  ${i.path.join(".")}: ${i.message}`)
      .join("\n");
    throw new Error(`Invalid environment settings:\n${problems}`);
  }
  if (result.data.NODE_ENV === "production" && !result.data.BLOB_READ_WRITE_TOKEN) {
    throw new Error(
      "Invalid environment settings:\n  BLOB_READ_WRITE_TOKEN is required in production",
    );
  }
  if (result.data.NODE_ENV === "production" && !result.data.REVALIDATE_URL) {
    throw new Error("Invalid environment settings:\n  REVALIDATE_URL is required in production");
  }
  if (result.data.NODE_ENV === "production" && (!result.data.MAIL_FROM || !result.data.SMTP_HOST)) {
    throw new Error(
      "Invalid environment settings:\n  MAIL_FROM and SMTP_HOST are required in production",
    );
  }
  return result.data;
}
