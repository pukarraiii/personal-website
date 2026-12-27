import { execSync } from "node:child_process";
import pg from "pg";

const DEFAULT_URL = "postgresql://app:app_dev_password@127.0.0.1:5432/professional_app_test";

// Creates the throwaway test database if needed and applies the migrations to it.
// Tests never touch the dev database (docs: apps/api/CLAUDE.md).
export default async function setup() {
  const url = new URL(process.env["TEST_DATABASE_URL"] ?? DEFAULT_URL);
  const name = url.pathname.slice(1);
  if (!name.endsWith("_test")) {
    throw new Error(
      `Refusing to run tests against "${name}": the database name must end in _test.`,
    );
  }
  const admin = new pg.Client({
    connectionString: url.toString().replace(`/${name}`, "/postgres"),
  });
  await admin.connect();
  const exists = await admin.query("select 1 from pg_database where datname = $1", [name]);
  if (exists.rowCount === 0) await admin.query(`create database "${name}"`);
  await admin.end();

  execSync("pnpm exec prisma migrate deploy", {
    stdio: "pipe",
    env: { ...process.env, DATABASE_URL: url.toString() },
  });
}
