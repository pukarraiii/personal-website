import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { SERVICE_FIELDS } from "./content-fixtures.js";
import {
  agent,
  buildApp,
  createOwner,
  resetDatabase,
  signedInOwner,
  type TestApp,
} from "./helpers.js";

// FR-SEO-04, BR-06: view and maintain redirects; loops and clashes are refused.
const ADMIN = "/api/v1/admin/content";
let t: TestApp;

beforeAll(() => {
  t = buildApp();
});
afterAll(async () => {
  await t.prisma.$disconnect();
});
beforeEach(async () => {
  await resetDatabase(t);
});

async function ownerAgent() {
  await createOwner(t);
  return (await signedInOwner(t)).agent;
}
type Owner = Awaited<ReturnType<typeof ownerAgent>>;
const add = (a: Owner, from: string, to: string) => a.post(`${ADMIN}/redirects`).send({ from, to });

describe("who may change redirects", () => {
  it("refuses every route without a session", async () => {
    const a = agent(t);
    expect((await a.get(`${ADMIN}/redirects`)).status).toBe(401);
    expect((await a.post(`${ADMIN}/redirects`).send({ from: "/a", to: "/b" })).status).toBe(401);
    expect((await a.delete(`${ADMIN}/redirects/x`)).status).toBe(401);
  });
});

describe("adding and removing", () => {
  it("lists what was added, normalises the paths and records it in the audit log", async () => {
    const a = await ownerAgent();
    const res = await add(a, " /old-page/ ", "/new-page");
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ from: "/old-page", to: "/new-page" });
    const list = await a.get(`${ADMIN}/redirects`);
    expect(list.body.items).toHaveLength(1);
    expect(await t.prisma.auditEntry.count({ where: { action: "redirect.created" } })).toBe(1);

    expect((await a.delete(`${ADMIN}/redirects/${res.body.id}`)).status).toBe(204);
    expect((await a.get(`${ADMIN}/redirects`)).body.items).toEqual([]);
    expect((await a.delete(`${ADMIN}/redirects/${res.body.id}`)).status).toBe(404);
    expect(await t.prisma.auditEntry.count({ where: { action: "redirect.deleted" } })).toBe(1);
  });

  it("serves the redirect to the public lookup with a 301", async () => {
    const a = await ownerAgent();
    await add(a, "/old", "/new");
    const res = await agent(t).get("/api/v1/public/redirects").query({ path: "/old" });
    expect(res.body).toEqual({ toPath: "/new", status: 301 });
  });

  it("refuses malformed paths, the same address and an address already redirecting", async () => {
    const a = await ownerAgent();
    for (const bad of ["old", "//evil.test", "/with space", "/a?b=1", "/a#b", "https://x.test"]) {
      expect((await add(a, bad, "/new")).status, bad).toBe(400);
    }
    const same = await add(a, "/x", "/x");
    expect(same.status).toBe(400);
    expect(same.body.error.fieldErrors.to).toEqual(["same_address"]);
    expect((await add(a, "/x", "/y")).status).toBe(201);
    expect((await add(a, "/x", "/z")).status).toBe(409);
  });

  it("refuses to redirect away from an address the site needs", async () => {
    const a = await ownerAgent();
    for (const from of ["/", "/admin", "/admin/content", "/api/v1", "/contact", "/about"]) {
      const res = await add(a, from, "/elsewhere");
      expect(res.status, from).toBe(400);
      expect(res.body.error.fieldErrors.from).toEqual(["reserved"]);
    }
    // A nested former address under a section is fine.
    expect((await add(a, "/services/old-name", "/services/new-name")).status).toBe(201);
  });

  it("refuses an address a published item is using, and allows it once unpublished", async () => {
    const a = await ownerAgent();
    const created = await a
      .post(ADMIN)
      .send({ type: "SERVICE", title: "Brand Design", content: SERVICE_FIELDS });
    const published = await a
      .post(`${ADMIN}/${created.body.id}/publish`)
      .send({ revision: created.body.revision });
    expect(published.status).toBe(200);
    const path = `/services/${created.body.slug}`;
    const clash = await add(a, path, "/elsewhere");
    expect(clash.status).toBe(409);
    expect(clash.body.error.code).toBe("address_in_use");
    await a
      .post(`${ADMIN}/${created.body.id}/unpublish`)
      .send({ revision: published.body.revision });
    expect((await add(a, path, "/elsewhere")).status).toBe(201);
  });
});

describe("loops and chains are prevented", () => {
  it("refuses a redirect that would lead back to where it started", async () => {
    const a = await ownerAgent();
    await add(a, "/a", "/b");
    const loop = await add(a, "/b", "/a");
    expect(loop.status).toBe(409);
    expect(loop.body.error.code).toBe("redirect_loop");
    await add(a, "/c", "/d");
    await add(a, "/b", "/c");
    expect((await add(a, "/d", "/a")).body.error.code).toBe("redirect_loop");
  });

  it("follows a target that itself redirects, so nothing is ever two steps", async () => {
    const a = await ownerAgent();
    await add(a, "/b", "/c");
    const res = await add(a, "/a", "/b");
    expect(res.body.to).toBe("/c");
    // Adding a redirect away from the end of a chain repoints everything that ended there.
    await add(a, "/c", "/d");
    const items = (await a.get(`${ADMIN}/redirects`)).body.items as { from: string; to: string }[];
    expect(Object.fromEntries(items.map((i) => [i.from, i.to]))).toEqual({
      "/a": "/d",
      "/b": "/d",
      "/c": "/d",
    });
  });
});
