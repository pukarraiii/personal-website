import { execSync } from "node:child_process";
import pg from "pg";
import { E2E_DATABASE_URL, REPO_ROOT } from "./env";

// Creates the throwaway end-to-end database if needed and applies the migrations to it.
export default async function globalSetup() {
  const url = new URL(E2E_DATABASE_URL);
  const name = url.pathname.slice(1);
  if (!name.endsWith("_e2e")) {
    throw new Error(`Refusing to run against "${name}": the database name must end in _e2e.`);
  }
  const admin = new pg.Client({
    connectionString: E2E_DATABASE_URL.replace(`/${name}`, "/postgres"),
  });
  await admin.connect();
  const exists = await admin.query("select 1 from pg_database where datname = $1", [name]);
  if (exists.rowCount === 0) await admin.query(`create database "${name}"`);
  await admin.end();

  execSync("pnpm --filter @app/api exec prisma migrate deploy", {
    cwd: REPO_ROOT,
    stdio: "pipe",
    env: { ...process.env, DATABASE_URL: E2E_DATABASE_URL },
  });
}
