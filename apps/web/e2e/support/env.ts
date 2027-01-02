import path from "node:path";

// End-to-end tests run their own API (4100) and web app (3100) against their own database, so they
// never touch the dev servers or the dev database. Everything here is a test-only throwaway value.
export const REPO_ROOT = path.resolve(__dirname, "../../../..");

export const API_PORT = 4100;
export const WEB_PORT = 3100;
export const API_URL = `http://localhost:${API_PORT}`;
export const WEB_URL = `http://localhost:${WEB_PORT}`;
export const MAIL_API = "http://127.0.0.1:8025/api/v1";

export const E2E_DATABASE_URL =
  process.env["E2E_DATABASE_URL"] ??
  "postgresql://app:app_dev_password@127.0.0.1:5432/professional_app_e2e";

export const OWNER = {
  name: "Test Owner",
  email: "owner@example.test",
  password: "e2e correct horse battery staple",
};

/** Environment for the API server and the seed script. */
export const API_ENV = {
  DATABASE_URL: E2E_DATABASE_URL,
  PORT: String(API_PORT),
  WEB_ORIGIN: WEB_URL,
  BETTER_AUTH_URL: API_URL,
  BETTER_AUTH_SECRET: "e2e-better-auth-secret-0123456789abcdef",
  REVALIDATE_SECRET: "e2e-revalidate-secret-value",
  // The real refresh is wired, so publishing shows on the public page at once.
  REVALIDATE_URL: `${WEB_URL}/api/revalidate`,
  SMTP_HOST: "127.0.0.1",
  SMTP_PORT: "1025",
  AUTH_RATE_LIMIT_PER_MINUTE: "5000",
  // The suite signs in and calls the API far faster than a person would.
  RATE_LIMIT_PER_MINUTE: "20000",
  MEDIA_RATE_LIMIT_PER_MINUTE: "5000",
  MEDIA_LOCAL_DIR: path.join(REPO_ROOT, "apps/api/.uploads-e2e"),
  RESET_REQUEST_LIMIT: "5000",
  OWNER_NAME: OWNER.name,
  OWNER_EMAIL: OWNER.email,
  OWNER_PASSWORD: OWNER.password,
};
