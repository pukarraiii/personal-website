import { afterEach, describe, expect, it, vi } from "vitest";
import { loadEnv } from "../src/config/env.js";
import { RefreshDispatcher } from "../src/integrations/revalidator/dispatcher.js";
import { HttpRevalidator, MemoryRevalidator } from "../src/integrations/revalidator/revalidator.js";
import {
  agent,
  buildApp,
  createOwner,
  resetDatabase,
  signedInOwner,
  TEST_DATABASE_URL,
  WEB_ORIGIN,
} from "./helpers.js";
import { SERVICE_FIELDS } from "./content-fixtures.js";

afterEach(() => vi.restoreAllMocks());

describe("HttpRevalidator", () => {
  it("posts the tags to the web app with the shared secret", async () => {
    const send = vi.fn(async () => new Response("{}", { status: 200 }));
    await new HttpRevalidator(
      "http://web.test/api/revalidate",
      "s3cret-value-123456",
      5000,
      send,
    ).refresh(["content", "content:service"]);
    const [url, init] = send.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://web.test/api/revalidate");
    expect(init.method).toBe("POST");
    expect(init.body).toBe(JSON.stringify({ tags: ["content", "content:service"] }));
    expect((init.headers as Record<string, string>)["authorization"]).toBe(
      "Bearer s3cret-value-123456",
    );
  });

  it("fails on a refusal without putting the secret in the message", async () => {
    const send = vi.fn(async () => new Response("no", { status: 401 }));
    const revalidator = new HttpRevalidator("http://web.test/x", "s3cret-value-123456", 5000, send);
    await expect(revalidator.refresh(["content"])).rejects.toThrow(/status 401/);
    await expect(revalidator.refresh(["content"])).rejects.not.toThrow(/s3cret/);
  });
});

describe("RefreshDispatcher", () => {
  const fast = [0, 0, 0];

  it("retries a failing refresh and stops once it works", async () => {
    const revalidator = new MemoryRevalidator(2);
    const dispatcher = new RefreshDispatcher(revalidator, fast, async () => undefined);
    dispatcher.dispatch(["content"]);
    await dispatcher.settle();
    expect(revalidator.calls).toHaveLength(3);
  });

  it("gives up after the last retry and says so, without throwing", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const revalidator = new MemoryRevalidator(99);
    const dispatcher = new RefreshDispatcher(revalidator, fast, async () => undefined);
    expect(() => dispatcher.dispatch(["content", "content:service"])).not.toThrow();
    await dispatcher.settle();
    expect(revalidator.calls).toHaveLength(4);
    expect(error).toHaveBeenCalledOnce();
    expect(String(error.mock.calls[0]?.[0])).toContain("content:service");
  });

  it("waits the configured time between tries", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const waits: number[] = [];
    const dispatcher = new RefreshDispatcher(
      new MemoryRevalidator(99),
      [10, 20, 30],
      async (ms) => {
        waits.push(ms);
      },
    );
    dispatcher.dispatch(["content"]);
    await dispatcher.settle();
    expect(waits).toEqual([10, 20, 30]);
  });
});

describe("a publish never depends on the web app (FR-ERR-03, NFR-PER-07)", () => {
  it("publishes at once even when the refresh keeps failing, then refreshes when it recovers", async () => {
    const revalidator = new MemoryRevalidator(2);
    const t = buildApp({}, undefined, { revalidator, refreshDelaysMs: [0, 0, 0] });
    try {
      await resetDatabase(t);
      await createOwner(t);
      const { agent: a } = await signedInOwner(t);
      const made = await a
        .post("/api/v1/admin/content")
        .send({ type: "SERVICE", content: SERVICE_FIELDS, title: "Refresh me" });
      const published = await a
        .post(`/api/v1/admin/content/${made.body.id}/publish`)
        .send({ revision: made.body.revision });
      expect(published.status).toBe(200);
      expect(published.body.state).toBe("PUBLISHED");
      expect((await agent(t).get("/api/v1/public/content/service/refresh-me")).status).toBe(200);

      await t.refresh.settle();
      expect(revalidator.calls).toHaveLength(3);
      expect(revalidator.calls[2]).toEqual([
        "content",
        "content:service",
        "content:service:refresh-me",
      ]);
    } finally {
      await t.prisma.$disconnect();
    }
  });
});

describe("settings for the refresh address", () => {
  const base = {
    NODE_ENV: "production",
    WEB_ORIGIN,
    DATABASE_URL: TEST_DATABASE_URL,
    REVALIDATE_SECRET: "a-long-enough-secret-value",
    BETTER_AUTH_SECRET: "test-better-auth-secret-0123456789abcdef",
    BETTER_AUTH_URL: "http://localhost:4000",
    SMTP_HOST: "127.0.0.1",
    MAIL_FROM: "Site <no-reply@example.test>",
    BLOB_READ_WRITE_TOKEN: "test-token-not-real",
  };
  it("needs file storage in production", () => {
    const without: Record<string, string> = { ...base };
    delete without.BLOB_READ_WRITE_TOKEN;
    expect(() =>
      loadEnv({ ...without, REVALIDATE_URL: "https://site.example/api/revalidate" }),
    ).toThrow(/BLOB_READ_WRITE_TOKEN is required in production/);
  });
  it("is required in production and optional elsewhere", () => {
    expect(() => loadEnv(base)).toThrow(/REVALIDATE_URL is required in production/);
    expect(() =>
      loadEnv({ ...base, REVALIDATE_URL: "https://site.example/api/revalidate" }),
    ).not.toThrow();
    expect(() => loadEnv({ ...base, NODE_ENV: "development" })).not.toThrow();
    expect(() => loadEnv({ ...base, REVALIDATE_URL: "not a url" })).toThrow();
  });
});
