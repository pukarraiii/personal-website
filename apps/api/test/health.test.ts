import { afterAll, beforeAll, describe, expect, it } from "vitest";
import supertest from "supertest";
import { buildApp, WEB_ORIGIN, type TestApp } from "./helpers.js";
import { loadEnv } from "../src/config/env.js";
import { compose } from "../src/composition.js";
import { TEST_DATABASE_URL } from "./helpers.js";

let t: TestApp;
beforeAll(() => {
  t = buildApp();
});
afterAll(async () => {
  await t.prisma.$disconnect();
});

describe("API basics", () => {
  it("answers the health check", async () => {
    const res = await supertest(t.app).get("/api/v1/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
  });

  it("returns the standard error shape for unknown routes", async () => {
    const res = await supertest(t.app).get("/api/v1/nope");
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("not_found");
  });

  it("sends security headers and hides the framework", async () => {
    const res = await supertest(t.app).get("/api/v1/health");
    expect(res.headers["x-powered-by"]).toBeUndefined();
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
  });

  it("answers cross-origin calls only for the configured web origin", async () => {
    const res = await supertest(t.app).get("/api/v1/health").set("Origin", "http://evil.example");
    expect(res.headers["access-control-allow-origin"]).toBe(WEB_ORIGIN);
    expect(res.headers["access-control-allow-origin"]).not.toBe("http://evil.example");
  });

  it("rejects a bad environment with a clear message", () => {
    expect(() => loadEnv({ NODE_ENV: "test" })).toThrow(/Invalid environment settings/);
  });

  it("rate-limits the sign-in routes (NFR-SEC-08)", async () => {
    const limited = compose(
      loadEnv({
        NODE_ENV: "test",
        WEB_ORIGIN,
        DATABASE_URL: TEST_DATABASE_URL,
        REVALIDATE_SECRET: "test-revalidate-secret-value",
        BETTER_AUTH_SECRET: "test-better-auth-secret-0123456789abcdef",
        BETTER_AUTH_URL: "http://localhost:4000",
        AUTH_RATE_LIMIT_PER_MINUTE: "3",
      }),
    );
    try {
      const codes: number[] = [];
      for (let i = 0; i < 5; i++) {
        const res = await supertest(limited.app).get("/api/v1/auth/get-session");
        codes.push(res.status);
      }
      expect(codes.slice(0, 3).every((c) => c !== 429)).toBe(true);
      expect(codes.slice(3)).toEqual([429, 429]);
    } finally {
      await limited.prisma.$disconnect();
    }
  });
});
