import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  agent,
  buildApp,
  createOwner,
  resetDatabase,
  signedInOwner,
  type TestApp,
} from "./helpers.js";
import { SERVICE_FIELDS } from "./content-fixtures.js";
import { png } from "./media-fixtures.js";

// What visitors can ask of the public API (BR-01, FR-SVC-07, FR-PRJ-02, FR-PRJ-03, FR-HOM-05).
const CONTENT = "/api/v1/admin/content";
const TAXONOMY = "/api/v1/admin/taxonomy";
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
type Item = { id: string; revision: number; slug: string };
async function make(a: Owner, type: string, title: string, content: Record<string, unknown>) {
  const res = await a.post(CONTENT).send({ type, title, content });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as Item;
}
const publish = async (a: Owner, item: { id: string; revision: number }) => {
  const res = await a.post(`${CONTENT}/${item.id}/publish`).send({ revision: item.revision });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body as { revision: number };
};
const upload = async (a: Owner, alt = "A picture") =>
  (
    await a
      .post(MEDIA)
      .field("altText", alt)
      .attach("file", await png(), { filename: "a.png" })
  ).body.id as string;
const add = async (a: Owner, kind: "categories" | "tags", name: string) =>
  (await a.post(`${TAXONOMY}/${kind}`).send({ name })).body.id as string;

async function publishedProject(a: Owner, title: string, extra: Record<string, unknown> = {}) {
  const cover = await upload(a);
  const item = await make(a, "PROJECT", title, {
    summary: "s",
    role: "r",
    cover: { mediaId: cover },
    ...extra,
  });
  await publish(a, item);
  return item;
}
async function publishedService(a: Owner, title: string, extra: Record<string, unknown> = {}) {
  const item = await make(a, "SERVICE", title, { ...SERVICE_FIELDS, ...extra });
  await publish(a, item);
  return item;
}
const titles = (res: { body: { items: { title: string }[] } }) =>
  res.body.items.map((i) => i.title);

describe("the public list (BR-01, FR-HOM-05)", () => {
  it("shows published items only, in the Owner's order", async () => {
    const a = await ownerAgent();
    const one = await publishedService(a, "One");
    const two = await publishedService(a, "Two");
    await make(a, "SERVICE", "Draft only", SERVICE_FIELDS);
    const gone = await publishedService(a, "Trashed");
    const live = (await a.get(`${CONTENT}/${gone.id}`)).body;
    await a.post(`${CONTENT}/${gone.id}/trash`).send({ revision: live.revision });
    // Until the Owner sets an order, the newest comes first.
    expect(titles(await agent(t).get(`${PUBLIC}/content/service`))).toEqual(["Two", "One"]);

    await a.post(`${CONTENT}/reorder`).send({
      type: "SERVICE",
      ids: [one.id, two.id, (await a.get(`${CONTENT}?type=SERVICE&state=DRAFT`)).body.items[0].id],
    });
    expect(titles(await agent(t).get(`${PUBLIC}/content/service`))).toEqual(["One", "Two"]);
  });

  it("returns only the ids asked for, in the Owner's order, and refuses a bad id", async () => {
    const a = await ownerAgent();
    const one = await publishedService(a, "One");
    await publishedService(a, "Two");
    const three = await publishedService(a, "Three");
    const res = await agent(t)
      .get(`${PUBLIC}/content/service`)
      .query({ ids: `${three.id},${one.id}` });
    expect(titles(res)).toEqual(["Three", "One"]);
    expect((await agent(t).get(`${PUBLIC}/content/service`).query({ ids: "nope" })).status).toBe(
      400,
    );
    expect((await agent(t).get(`${PUBLIC}/content/service`).query({ unknown: "1" })).status).toBe(
      400,
    );
  });

  it("pages with a cursor and says when there is no more", async () => {
    const a = await ownerAgent();
    for (const name of ["A", "B", "C", "D", "E"]) await publishedService(a, name);
    const first = await agent(t).get(`${PUBLIC}/content/service`).query({ limit: 2 });
    expect(titles(first)).toEqual(["E", "D"]);
    expect(first.body.nextCursor).toBe("2");
    const second = await agent(t)
      .get(`${PUBLIC}/content/service`)
      .query({ limit: 2, cursor: first.body.nextCursor });
    expect(titles(second)).toEqual(["C", "B"]);
    const last = await agent(t)
      .get(`${PUBLIC}/content/service`)
      .query({ limit: 2, cursor: second.body.nextCursor });
    expect(titles(last)).toEqual(["A"]);
    expect(last.body.nextCursor).toBeNull();
  });

  it("filters services by audience", async () => {
    const a = await ownerAgent();
    await publishedService(a, "For firms", { audience: ["SME", "ORGANISATION"] });
    await publishedService(a, "For people", { audience: ["INDIVIDUAL"] });
    await publishedService(a, "For anyone");
    expect(
      titles(await agent(t).get(`${PUBLIC}/content/service`).query({ audience: "SME" })),
    ).toEqual(["For firms"]);
    expect(
      (await agent(t).get(`${PUBLIC}/content/service`).query({ audience: "EVERYONE" })).status,
    ).toBe(400);
  });

  it("filters projects by category and tag, using the live copy only", async () => {
    const a = await ownerAgent();
    const branding = await add(a, "categories", "Branding");
    const web = await add(a, "categories", "Web");
    const logo = await add(a, "tags", "Logo");
    await publishedProject(a, "Brand one", { categoryIds: [branding], tagIds: [logo] });
    const second = await publishedProject(a, "Web one", { categoryIds: [web] });
    // An unpublished edit must not change what the public filter sees.
    const current = (await a.get(`${CONTENT}/${second.id}`)).body;
    await a.patch(`${CONTENT}/${second.id}`).send({
      revision: current.revision,
      content: { ...current.content, categoryIds: [branding] },
    });
    const byCategory = await agent(t)
      .get(`${PUBLIC}/content/project`)
      .query({ categoryId: branding });
    expect(titles(byCategory)).toEqual(["Brand one"]);
    expect(titles(await agent(t).get(`${PUBLIC}/content/project`).query({ tagId: logo }))).toEqual([
      "Brand one",
    ]);
    expect(
      titles(await agent(t).get(`${PUBLIC}/content/project`).query({ categoryId: web })),
    ).toEqual(["Web one"]);
  });

  it("leaves the client name off without permission (FR-PRJ-09)", async () => {
    const a = await ownerAgent();
    const category = await add(a, "categories", "Work");
    await publishedProject(a, "Hidden client", {
      categoryIds: [category],
      clientName: "Acme",
      clientPermission: false,
    });
    await publishedProject(a, "Named client", {
      categoryIds: [category],
      clientName: "Beta",
      clientPermission: true,
    });
    const list = await agent(t).get(`${PUBLIC}/content/project`);
    const json = JSON.stringify(list.body);
    expect(json).not.toContain("Acme");
    expect(json).toContain("Beta");
    expect(json).not.toContain("clientPermission");
  });
});

describe("public pictures, in a batch", () => {
  it("returns what a page needs for several pictures and leaves out unknown ids", async () => {
    const a = await ownerAgent();
    const one = await upload(a, "First");
    const two = await upload(a, "Second");
    const res = await agent(t)
      .get(`${PUBLIC}/media`)
      .query({ ids: `${one},${two},11111111-2222-4333-8444-555555555555` });
    expect(res.status).toBe(200);
    expect(res.body.items.map((i: { alt: string }) => i.alt).sort()).toEqual(["First", "Second"]);
    expect(Object.keys(res.body.items[0]).sort()).toEqual(
      [
        "alt",
        "caption",
        "decorative",
        "files",
        "height",
        "id",
        "kind",
        "mimeType",
        "url",
        "width",
      ].sort(),
    );
  });

  it("refuses no ids, a bad id, and more than 50", async () => {
    await ownerAgent();
    expect((await agent(t).get(`${PUBLIC}/media`)).status).toBe(400);
    expect((await agent(t).get(`${PUBLIC}/media`).query({ ids: "abc" })).status).toBe(400);
    const many = Array.from(
      { length: 51 },
      (_, i) => `11111111-2222-4333-8444-5555555555${10 + i}`,
    );
    expect(
      (
        await agent(t)
          .get(`${PUBLIC}/media`)
          .query({ ids: many.join(",") })
      ).status,
    ).toBe(400);
  });

  it("asks the web app to refresh pictures after an edit, a replacement or a delete", async () => {
    const a = await ownerAgent();
    const id = await upload(a);
    refreshed.length = 0;
    await a.patch(`${MEDIA}/${id}`).send({ altText: "Changed" });
    expect(refreshed.flat()).toContain("media");
    refreshed.length = 0;
    await a
      .post(`${MEDIA}/${id}/replace`)
      .attach("file", await png(300, 150), { filename: "b.png" });
    expect(refreshed.flat()).toContain("media");
    refreshed.length = 0;
    await a.delete(`${MEDIA}/${id}`);
    expect(refreshed.flat()).toContain("media");
  });
});

describe("public categories and tags", () => {
  it("lists only those a live project uses", async () => {
    const a = await ownerAgent();
    const used = await add(a, "categories", "Used");
    await add(a, "categories", "Unused");
    const draftOnly = await add(a, "categories", "Draft only");
    const tag = await add(a, "tags", "Logo");
    await add(a, "tags", "Lonely");
    await publishedProject(a, "Live", { categoryIds: [used], tagIds: [tag] });
    const cover = await upload(a);
    await make(a, "PROJECT", "Draft", { cover: { mediaId: cover }, categoryIds: [draftOnly] });
    const res = await agent(t).get(`${PUBLIC}/taxonomy`);
    expect(res.status).toBe(200);
    expect(res.body.categories.map((c: { name: string }) => c.name)).toEqual(["Used"]);
    expect(res.body.tags.map((c: { name: string }) => c.name)).toEqual(["Logo"]);
    expect(res.body.categories[0]).toMatchObject({ slug: "used", projects: 1 });
  });

  it("asks the web app to refresh after a rename, a merge and a delete", async () => {
    const a = await ownerAgent();
    const one = await add(a, "categories", "One");
    const two = await add(a, "categories", "Two");
    const three = await add(a, "categories", "Three");
    refreshed.length = 0;
    await a.patch(`${TAXONOMY}/categories/${one}`).send({ name: "Uno" });
    expect(refreshed.flat()).toContain("taxonomy");
    refreshed.length = 0;
    await a.post(`${TAXONOMY}/categories/${two}/merge`).send({ intoId: three });
    expect(refreshed.flat()).toContain("taxonomy");
    refreshed.length = 0;
    await a.post(`${TAXONOMY}/categories/${three}/delete`).send({});
    expect(refreshed.flat()).toContain("taxonomy");
  });
});
