import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  agent,
  buildApp,
  createOwner,
  resetDatabase,
  signedInOwner,
  type TestApp,
} from "./helpers.js";
import { PAGE_FIELDS, SERVICE_FIELDS } from "./content-fixtures.js";
import { png } from "./media-fixtures.js";

const CONTENT = "/api/v1/admin/content";
const TAXONOMY = "/api/v1/admin/taxonomy";
const MENUS = "/api/v1/admin/menus";
const MEDIA = "/api/v1/admin/media";
const PUBLIC = "/api/v1/public";

let t: TestApp;
const refreshed: string[][] = [];
beforeAll(() => {
  t = buildApp({}, undefined, { afterCommit: (tags) => refreshed.push(tags) });
});
afterAll(async () => {
  await t.prisma.$disconnect();
});
beforeEach(async () => {
  await resetDatabase(t);
  refreshed.length = 0;
});

type Owner = Awaited<ReturnType<typeof signedInOwner>>["agent"];
async function ownerAgent(): Promise<Owner> {
  await createOwner(t);
  return (await signedInOwner(t)).agent;
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Item = { id: string; revision: number; slug: string; content: Record<string, any> };
async function make(a: Owner, type: string, title: string, content: Record<string, unknown>) {
  const res = await a.post(CONTENT).send({ type, title, content });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as Item;
}
const publish = (a: Owner, item: { id: string; revision: number }) =>
  a.post(`${CONTENT}/${item.id}/publish`).send({ revision: item.revision });
const add = async (a: Owner, kind: "categories" | "tags", name: string) => {
  const res = await a.post(`${TAXONOMY}/${kind}`).send({ name });
  expect(res.status).toBe(201);
  return res.body.id as string;
};
async function project(a: Owner, title: string, extra: Record<string, unknown>) {
  const cover = (
    await a
      .post(MEDIA)
      .field("altText", "x")
      .attach("file", await png(), { filename: "a.png" })
  ).body.id;
  return make(a, "PROJECT", title, {
    summary: "s",
    role: "r",
    cover: { mediaId: cover },
    ...extra,
  });
}

describe("who may change categories, tags and menus", () => {
  it("refuses everything without a session, another role, and another origin", async () => {
    for (const [method, path] of [
      ["get", `${TAXONOMY}/categories`],
      ["post", `${TAXONOMY}/tags`],
      ["get", MENUS],
      ["post", MENUS],
    ] as const) {
      expect((await agent(t)[method](path)).status, path).toBe(401);
    }
    const owner = await ownerAgent();
    const res = await owner
      .post(`${TAXONOMY}/tags`)
      .set("Origin", "https://evil.example")
      .send({ name: "x" });
    expect(res.status).toBe(403);
    await resetDatabase(t);
    await createOwner(t, "someone-else");
    const { agent: other } = await signedInOwner(t);
    expect((await other.get(`${TAXONOMY}/categories`)).status).toBe(403);
    expect((await other.get(MENUS)).status).toBe(403);
  });
  it("lists menus to visitors without a session, showing only what they may see", async () => {
    expect((await agent(t).get(`${PUBLIC}/menus`)).body).toEqual({ primary: [], footer: [] });
  });
});

describe("categories and tags (FR-PRM-02, 03, 08)", () => {
  it("creates, renames and refuses a duplicate name", async () => {
    const a = await ownerAgent();
    const id = await add(a, "categories", "Branding");
    expect(
      (await a.post(`${TAXONOMY}/categories`).send({ name: "branding" })).body.error.code,
    ).toBe("name_taken");
    expect((await a.post(`${TAXONOMY}/categories`).send({ name: "" })).status).toBe(400);
    expect((await a.post(`${TAXONOMY}/categories`).send({ name: "x".repeat(51) })).status).toBe(
      400,
    );
    const renamed = await a.patch(`${TAXONOMY}/categories/${id}`).send({ name: "Brand identity" });
    expect(renamed.body).toMatchObject({ name: "Brand identity", projects: 0 });
    expect((await a.get(`${TAXONOMY}/categories`)).body.items).toHaveLength(1);
    expect((await a.patch(`${TAXONOMY}/categories/not-an-id`).send({ name: "x" })).status).toBe(
      404,
    );
    expect((await a.get(`${TAXONOMY}/widgets`)).status).toBe(400);
  });

  it("counts the projects that use each one", async () => {
    const a = await ownerAgent();
    const cat = await add(a, "categories", "Branding");
    await project(a, "One", { categoryIds: [cat] });
    await project(a, "Two", { categoryIds: [cat] });
    const list = await a.get(`${TAXONOMY}/categories`);
    expect(list.body.items[0]).toMatchObject({ name: "Branding", projects: 2 });
    expect(
      (await a.get(`${TAXONOMY}/categories/${cat}/usage`)).body.projects.map(
        (p: { title: string }) => p.title,
      ),
    ).toEqual(["One", "Two"]);
  });

  it("merges two categories: projects move over, live copies too, and the old one is gone (FR-PRM-03)", async () => {
    const a = await ownerAgent();
    const from = await add(a, "categories", "Logos");
    const into = await add(a, "categories", "Branding");
    const p1 = await project(a, "One", { categoryIds: [from] });
    const p2 = await project(a, "Two", { categoryIds: [from, into] });
    const live = (await publish(a, p1)).body as Item;
    refreshed.length = 0;

    const res = await a.post(`${TAXONOMY}/categories/${from}/merge`).send({ intoId: into });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: into, projects: 2 });
    expect((await a.get(`${CONTENT}/${p1.id}`)).body.content.categoryIds).toEqual([into]);
    expect((await a.get(`${CONTENT}/${p2.id}`)).body.content.categoryIds).toEqual([into]); // no duplicate
    expect(
      (await agent(t).get(`${PUBLIC}/content/project/${live.slug}`)).body.content.categoryIds,
    ).toEqual([into]);
    expect((await a.get(`${TAXONOMY}/categories`)).body.items).toHaveLength(1);
    expect(refreshed.flat()).toContain("content:project");
    expect(
      (await a.post(`${TAXONOMY}/categories/${into}/merge`).send({ intoId: into })).status,
    ).toBe(400);
    expect(await t.prisma.auditEntry.count({ where: { action: "taxonomy.merged" } })).toBe(1);
  });

  it("will not delete something projects use without a replacement or a clear yes (FR-PRM-08)", async () => {
    const a = await ownerAgent();
    const old = await add(a, "categories", "Old");
    const fresh = await add(a, "categories", "New");
    const p = await project(a, "One", { categoryIds: [old] });

    const refused = await a.post(`${TAXONOMY}/categories/${old}/delete`).send({});
    expect(refused.status).toBe(409);
    expect(refused.body.error.code).toBe("in_use");
    expect(refused.body.error.details.projects).toEqual([
      expect.objectContaining({ title: "One" }),
    ]);
    expect((await a.get(`${TAXONOMY}/categories`)).body.items).toHaveLength(2);

    expect(
      (await a.post(`${TAXONOMY}/categories/${old}/delete`).send({ replacementId: fresh })).status,
    ).toBe(204);
    expect((await a.get(`${CONTENT}/${p.id}`)).body.content.categoryIds).toEqual([fresh]);

    const loose = await add(a, "categories", "Loose");
    const q = await project(a, "Two", { categoryIds: [loose] });
    expect(
      (await a.post(`${TAXONOMY}/categories/${loose}/delete`).send({ confirmRemoval: true }))
        .status,
    ).toBe(204);
    expect((await a.get(`${CONTENT}/${q.id}`)).body.content.categoryIds).toEqual([]);
    // An unused one needs no question at all.
    const unused = await add(a, "tags", "Spare");
    expect((await a.post(`${TAXONOMY}/tags/${unused}/delete`).send({})).status).toBe(204);
  });
});

describe("menus (FR-PGM-06, 07; FR-NAV-03, 04)", () => {
  it("adds entries in order, with a 30-character label limit and exactly one target", async () => {
    const a = await ownerAgent();
    const one = await a.post(MENUS).send({ menu: "PRIMARY", label: "Services", url: "/services" });
    const two = await a
      .post(MENUS)
      .send({ menu: "PRIMARY", label: "Portfolio", url: "/portfolio" });
    expect([one.body.position, two.body.position]).toEqual([0, 1]);
    expect(
      (await a.post(MENUS).send({ menu: "FOOTER", label: "Privacy", url: "/privacy" })).body
        .position,
    ).toBe(0);
    expect(
      (await a.post(MENUS).send({ menu: "PRIMARY", label: "x".repeat(31), url: "/a" })).status,
    ).toBe(400);
    expect(
      (
        await a.post(MENUS).send({
          menu: "PRIMARY",
          label: "Both",
          url: "/a",
          contentId: "11111111-2222-4333-8444-555555555555",
        })
      ).status,
    ).toBe(400);
    expect((await a.post(MENUS).send({ menu: "PRIMARY", label: "None" })).status).toBe(400);
    expect(
      (await a.post(MENUS).send({ menu: "PRIMARY", label: "Insecure", url: "http://example.com" }))
        .status,
    ).toBe(400);
    expect(
      (await a.post(MENUS).send({ menu: "PRIMARY", label: "Script", url: "javascript:alert(1)" }))
        .status,
    ).toBe(400);
    expect(
      (
        await a.post(MENUS).send({
          menu: "PRIMARY",
          label: "Gone",
          contentId: "11111111-2222-4333-8444-555555555555",
        })
      ).body.error.fieldErrors,
    ).toEqual({ contentId: ["not_found"] });
  });

  it("reorders, renames, hides and removes", async () => {
    const a = await ownerAgent();
    const first = (await a.post(MENUS).send({ menu: "PRIMARY", label: "A", url: "/a" })).body;
    const second = (await a.post(MENUS).send({ menu: "PRIMARY", label: "B", url: "/b" })).body;
    expect(
      (await a.post(`${MENUS}/reorder`).send({ menu: "PRIMARY", ids: [second.id, first.id] }))
        .status,
    ).toBe(204);
    const labels = async () =>
      (await a.get(MENUS)).body.entries.map((e: { label: string }) => e.label);
    expect(await labels()).toEqual(["B", "A"]);
    expect(
      (await a.post(`${MENUS}/reorder`).send({ menu: "PRIMARY", ids: [first.id] })).body.error.code,
    ).toBe("stale_list");
    expect(
      (await a.patch(`${MENUS}/${first.id}`).send({ label: "Alpha", visible: false })).body,
    ).toMatchObject({ label: "Alpha", visible: false });
    expect((await a.delete(`${MENUS}/${second.id}`)).status).toBe(204);
    expect(await labels()).toEqual(["Alpha"]);
    expect((await a.delete(`${MENUS}/${second.id}`)).status).toBe(404);
  });

  it("hides an entry whose target is not published, warns the Owner, and shows it again once published (AC-NAV-2, FR-PGM-07)", async () => {
    const a = await ownerAgent();
    const page = await make(a, "PAGE", "About me", PAGE_FIELDS);
    const entry = (await a.post(MENUS).send({ menu: "FOOTER", label: "About", contentId: page.id }))
      .body;
    expect(entry).toMatchObject({
      warning: "target_unpublished",
      target: { kind: "content", title: "About me", state: "DRAFT" },
    });
    expect((await agent(t).get(`${PUBLIC}/menus`)).body.footer).toEqual([]);

    const live = (await publish(a, page)).body as Item;
    expect((await agent(t).get(`${PUBLIC}/menus`)).body.footer).toEqual([
      { label: "About", path: "/about-me", external: false },
    ]);
    expect((await a.get(MENUS)).body.entries[0].warning).toBeNull();

    await a.post(`${CONTENT}/${live.id}/unpublish`).send({ revision: live.revision + 1 });
    await t.prisma.contentItem.update({ where: { id: live.id }, data: { state: "UNPUBLISHED" } });
    expect((await agent(t).get(`${PUBLIC}/menus`)).body.footer).toEqual([]);
    expect((await a.get(MENUS)).body.entries[0].warning).toBe("target_unpublished");
  });

  it("marks outside addresses as external, leaves hidden entries out, and keeps the order", async () => {
    const a = await ownerAgent();
    await a.post(MENUS).send({ menu: "PRIMARY", label: "Home", url: "/" });
    await a.post(MENUS).send({ menu: "PRIMARY", label: "Hidden", url: "/secret", visible: false });
    await a.post(MENUS).send({ menu: "PRIMARY", label: "Blog", url: "https://blog.example.com/" });
    expect((await agent(t).get(`${PUBLIC}/menus`)).body.primary).toEqual([
      { label: "Home", path: "/", external: false },
      { label: "Blog", path: "https://blog.example.com/", external: true },
    ]);
  });

  it("refreshes the site when a menu changes, and removes an entry when its page is deleted for good", async () => {
    const a = await ownerAgent();
    const page = await make(a, "PAGE", "Temp", PAGE_FIELDS);
    await a.post(MENUS).send({ menu: "PRIMARY", label: "Temp", contentId: page.id });
    expect(refreshed.flat()).toContain("menus");
    await t.prisma.contentItem.delete({ where: { id: page.id } });
    expect((await a.get(MENUS)).body.entries).toEqual([]);
  });

  it("does not let a service or testimonial-only type be used where a page is needed", async () => {
    const a = await ownerAgent();
    const testimonial = await make(a, "TESTIMONIAL", "Words", { quotation: "q" });
    const res = await a
      .post(MENUS)
      .send({ menu: "PRIMARY", label: "T", contentId: testimonial.id });
    expect(res.status).toBe(400);
    const service = await make(a, "SERVICE", "Brand", SERVICE_FIELDS);
    expect(
      (await a.post(MENUS).send({ menu: "PRIMARY", label: "S", contentId: service.id })).status,
    ).toBe(201);
  });
});
