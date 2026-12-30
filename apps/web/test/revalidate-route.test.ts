import { beforeEach, describe, expect, it, vi } from "vitest";

const revalidateTag = vi.fn();
vi.mock("next/cache", () => ({ revalidateTag: (...a: unknown[]) => revalidateTag(...a) }));

import { POST } from "../src/app/api/revalidate/route";
import { isAuthorized, parseTags } from "../src/lib/revalidate";

const SECRET = "a-long-enough-shared-secret";

function call(init: { auth?: string | null; body?: unknown; raw?: string }) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (init.auth !== null) headers["authorization"] = init.auth ?? `Bearer ${SECRET}`;
  return POST(
    new Request("http://web.test/api/revalidate", {
      method: "POST",
      headers,
      body: init.raw ?? JSON.stringify("body" in init ? init.body : { tags: ["content"] }),
    }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env["REVALIDATE_SECRET"] = SECRET;
});

describe("who may ask (FR-ERR-05)", () => {
  it("refuses a missing, wrong or malformed secret and refreshes nothing", async () => {
    for (const auth of [null, "Bearer wrong", `Basic ${SECRET}`, SECRET, "Bearer "]) {
      const res = await call({ auth });
      expect(res.status, String(auth)).toBe(401);
    }
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("refuses everything when no secret is configured, or one that is too short", async () => {
    delete process.env["REVALIDATE_SECRET"];
    expect((await call({ auth: "Bearer anything" })).status).toBe(401);
    process.env["REVALIDATE_SECRET"] = "short";
    expect((await call({ auth: "Bearer short" })).status).toBe(401);
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("compares in constant time (hashes first), so length and content do not matter", () => {
    expect(isAuthorized(`Bearer ${SECRET}`, SECRET)).toBe(true);
    expect(isAuthorized(`Bearer ${SECRET}x`, SECRET)).toBe(false);
    expect(isAuthorized(`Bearer ${SECRET.slice(1)}`, SECRET)).toBe(false);
    expect(isAuthorized(null, SECRET)).toBe(false);
  });
});

describe("what may be refreshed", () => {
  it("marks each named content or settings tag stale at once", async () => {
    const tags = ["content", "content:service", "content:service:brand-design", "settings"];
    const res = await call({ body: { tags } });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ revalidated: tags });
    expect(revalidateTag).toHaveBeenCalledTimes(4);
    expect(revalidateTag).toHaveBeenCalledWith("content:service:brand-design", { expire: 0 });
  });

  it("takes a slug in another script, and ignores a repeated tag", async () => {
    const res = await call({ body: { tags: ["content:page:मेरो-परियोजना", "content", "content"] } });
    expect(res.status).toBe(200);
    expect(revalidateTag).toHaveBeenCalledTimes(2);
  });

  it("refuses unknown tags, odd shapes and too many tags", async () => {
    const bad: unknown[] = [
      { tags: ["posts"] },
      { tags: ["content:SERVICE"] },
      { tags: ["content:service:a:b"] },
      { tags: ["content;drop"] },
      { tags: [] },
      { tags: "content" },
      { tags: [1] },
      { tags: Array.from({ length: 21 }, (_, i) => `content:page:p${i}`) },
      { tags: ["content"], extra: true },
      ["content"],
      null,
    ];
    for (const body of bad) {
      expect((await call({ body })).status, JSON.stringify(body)).toBe(400);
    }
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("refuses text that is not JSON, and a body that is too large", async () => {
    expect((await call({ raw: "not json" })).status).toBe(400);
    expect(
      (await call({ raw: JSON.stringify({ tags: ["content"], pad: "x".repeat(5000) }) })).status,
    ).toBe(413);
  });

  it("checks the secret before reading the body", async () => {
    const res = await call({ auth: "Bearer wrong", raw: "not json" });
    expect(res.status).toBe(401);
  });
});

describe("parseTags", () => {
  it("accepts only an object with a tags list", () => {
    expect(parseTags({ tags: ["settings"] })).toEqual(["settings"]);
    expect(parseTags({})).toBeNull();
    expect(parseTags(undefined)).toBeNull();
  });
});
