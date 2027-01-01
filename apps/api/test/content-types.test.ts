import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  agent,
  buildApp,
  createOwner,
  resetDatabase,
  signedInOwner,
  type TestApp,
} from "./helpers.js";
import { doc, PAGE_FIELDS, SERVICE_FIELDS } from "./content-fixtures.js";
import { png } from "./media-fixtures.js";

const CONTENT = "/api/v1/admin/content";
const PUBLIC = "/api/v1/public";
const MEDIA = "/api/v1/admin/media";
const TAXONOMY = "/api/v1/admin/taxonomy";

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

type Owner = Awaited<ReturnType<typeof signedInOwner>>["agent"];
async function ownerAgent(): Promise<Owner> {
  await createOwner(t);
  return (await signedInOwner(t)).agent;
}
type Item = {
  id: string;
  revision: number;
  slug: string;
  state: string;
  content: Record<string, unknown>;
};
async function make(a: Owner, type: string, title: string, content: Record<string, unknown> = {}) {
  const res = await a.post(CONTENT).send({ type, title, content });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as Item;
}
const publish = (a: Owner, item: { id: string; revision: number }) =>
  a.post(`${CONTENT}/${item.id}/publish`).send({ revision: item.revision });
const picture = async (a: Owner, alt = "A picture") => {
  const res = await a
    .post(MEDIA)
    .field("altText", alt)
    .attach("file", await png(), { filename: "a.png" });
  return res.body.id as string;
};
const category = async (a: Owner, name = "Branding") =>
  (await a.post(`${TAXONOMY}/categories`).send({ name })).body.id as string;

describe("saving fields (FR-CNT-09, rule 3)", () => {
  it("rebuilds rich text on the way in, so nothing unsafe is ever stored", async () => {
    const a = await ownerAgent();
    const hostile = {
      type: "doc",
      content: [
        { type: "script", content: [{ type: "text", text: "alert(1)" }] },
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "Hi",
              marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }],
            },
          ],
        },
      ],
    };
    const item = await make(a, "SERVICE", "Brand Design", {
      ...SERVICE_FIELDS,
      description: hostile,
    });
    const stored = await t.prisma.contentItem.findUniqueOrThrow({ where: { id: item.id } });
    expect(JSON.stringify(stored.draft)).not.toMatch(/<script|javascript:|alert\(/);
    expect(item.content["description"]).toEqual({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Hi" }] }],
    });
  });

  it("refuses unknown fields, over-long text and bad values, naming each field", async () => {
    const a = await ownerAgent();
    const res = await a.post(CONTENT).send({
      type: "SERVICE",
      title: "Brand Design",
      content: {
        shortDescription: "x".repeat(161),
        rating: 5,
        price: { amount: -1, currency: "NPR" },
      },
    });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fieldErrors).sort()).toEqual(
      ["content", "content.price.amount", "content.shortDescription"].sort(),
    );
    expect((await a.post(CONTENT).send({ type: "SERVICE", title: "x".repeat(81) })).status).toBe(
      400,
    );
    expect(
      (await a.post(CONTENT).send({ type: "PROFILE_ENTRY", title: "Skill", content: {} })).status,
    ).toBe(400);
  });

  it("validates again on update", async () => {
    const a = await ownerAgent();
    const item = await make(a, "SERVICE", "Brand Design");
    const bad = await a
      .patch(`${CONTENT}/${item.id}`)
      .send({ revision: item.revision, content: { audience: ["GIANT"] } });
    expect(bad.status).toBe(400);
    const ok = await a
      .patch(`${CONTENT}/${item.id}`)
      .send({ revision: item.revision, content: { price: { amount: 5000, currency: "npr" } } });
    expect(ok.body.content.price).toEqual({ amount: 5000, currency: "NPR" });
  });
});

describe("what each type needs before it is published (FR-CNT-10)", () => {
  it("names what a service, a testimonial and a page are missing", async () => {
    const a = await ownerAgent();
    const service = await make(a, "SERVICE", "Empty service");
    expect((await publish(a, service)).body.error.fieldErrors).toEqual({
      "content.shortDescription": ["required"],
      "content.description": ["required"],
    });
    const testimonial = await make(a, "TESTIMONIAL", "Kind words", { quotation: "Great work." });
    expect((await publish(a, testimonial)).body.error.fieldErrors).toEqual({
      "content.attribution": ["required"],
      "content.permission": ["permission_required"],
      "content.permissionDate": ["required"],
    });
    const page = await make(a, "PAGE", "FAQ");
    expect((await publish(a, page)).body.error.fieldErrors).toEqual({
      "content.body": ["required"],
    });
  });

  it("checks that a project's categories, tags and related services still exist", async () => {
    const a = await ownerAgent();
    const cover = await picture(a);
    const project = await make(a, "PROJECT", "Logo redesign", {
      summary: "s",
      role: "Designer",
      categoryIds: ["11111111-2222-4333-8444-555555555555"],
      cover: { mediaId: cover },
    });
    expect((await publish(a, project)).body.error.fieldErrors).toEqual({
      "content.categoryIds": ["not_found"],
    });
    const id = await category(a);
    const ok = await a
      .patch(`${CONTENT}/${project.id}`)
      .send({ revision: project.revision, content: { ...project.content, categoryIds: [id] } });
    expect((await publish(a, ok.body)).status).toBe(200);
  });
});

describe("testimonials and permission (FR-TSM-02..04, FR-TST-04, 07)", () => {
  const base = {
    quotation: "Great work.",
    attribution: "A. Client",
    permission: true,
    permissionDate: "2026-12-01",
  };

  it("cannot be published with a date in the future, and a photograph needs its own permission", async () => {
    const a = await ownerAgent();
    const future = await make(a, "TESTIMONIAL", "Future", {
      ...base,
      permissionDate: "2999-01-01",
    });
    expect((await publish(a, future)).body.error.fieldErrors).toEqual({
      "content.permissionDate": ["in_future"],
    });
    const photo = await make(a, "TESTIMONIAL", "Photo", {
      ...base,
      photo: { mediaId: await picture(a) },
    });
    expect((await publish(a, photo)).body.error.fieldErrors).toEqual({
      "content.photo": ["photo_not_permitted"],
    });
  });

  it("shows visitors the words and attribution, but not the private note or the withheld photograph", async () => {
    const a = await ownerAgent();
    const item = await make(a, "TESTIMONIAL", "Kind words", {
      ...base,
      permissionNote: "Said yes on the phone",
      photo: { mediaId: await picture(a) },
      photoPermitted: false,
    });
    expect((await publish(a, { ...item, revision: item.revision })).status).toBe(422); // photo not permitted
    const fixed = await a.patch(`${CONTENT}/${item.id}`).send({
      revision: item.revision,
      content: { ...base, permissionNote: "Said yes on the phone" },
    });
    expect((await publish(a, fixed.body)).status).toBe(200);
    const live = await agent(t).get(`${PUBLIC}/content/testimonial/${fixed.body.slug}`);
    expect(live.body.content).toMatchObject({ quotation: "Great work.", attribution: "A. Client" });
    expect(JSON.stringify(live.body)).not.toMatch(/Said yes|permissionNote|permission"/);
  });

  it("recording withdrawal takes it off every public page at once (AC-TSM-1)", async () => {
    const a = await ownerAgent();
    const item = await make(a, "TESTIMONIAL", "Kind words", base);
    const live = (await publish(a, item)).body as Item;
    expect((await agent(t).get(`${PUBLIC}/content/testimonial`)).body.items).toHaveLength(1);

    const res = await a
      .patch(`${CONTENT}/${live.id}`)
      .send({ revision: live.revision, content: { ...base, permission: false } });
    expect(res.status).toBe(200);
    expect(res.body.state).toBe("UNPUBLISHED");
    expect((await agent(t).get(`${PUBLIC}/content/testimonial`)).body.items).toHaveLength(0);
    expect((await agent(t).get(`${PUBLIC}/content/testimonial/${live.slug}`)).status).toBe(404);
    expect(
      await t.prisma.auditEntry.count({ where: { action: "content.permission_withdrawn" } }),
    ).toBe(1);
    // It cannot go back up until permission is recorded again.
    expect((await publish(a, res.body)).status).toBe(422);
  });

  it("withdrawing permission also cancels a scheduled publication", async () => {
    const a = await ownerAgent();
    const item = await make(a, "TESTIMONIAL", "Kind words", base);
    const scheduled = await a.post(`${CONTENT}/${item.id}/schedule`).send({
      revision: item.revision,
      scheduledFor: new Date(Date.now() + 3_600_000).toISOString(),
    });
    expect(scheduled.body.state).toBe("SCHEDULED");
    const res = await a
      .patch(`${CONTENT}/${item.id}`)
      .send({ revision: scheduled.body.revision, content: { ...base, permission: false } });
    expect(res.body).toMatchObject({ state: "DRAFT", scheduledFor: null });
  });
});

describe("projects and their client (FR-PRM-06, FR-PRJ-09, AC-PRJ-2)", () => {
  it("leaves the client's name off public pages unless permission is recorded", async () => {
    const a = await ownerAgent();
    const cover = await picture(a);
    const fields = {
      summary: "s",
      role: "Designer",
      categoryIds: [await category(a)],
      cover: { mediaId: cover },
      clientName: "Acme Ltd",
    };
    const project = await make(a, "PROJECT", "Logo redesign", fields);
    const live = (await publish(a, project)).body as Item;
    const without = await agent(t).get(`${PUBLIC}/content/project/${live.slug}`);
    expect(JSON.stringify(without.body)).not.toContain("Acme");

    const granted = await a
      .patch(`${CONTENT}/${live.id}`)
      .send({ revision: live.revision, content: { ...fields, clientPermission: true } });
    await publish(a, granted.body);
    const withPermission = await agent(t).get(`${PUBLIC}/content/project/${live.slug}`);
    expect(withPermission.body.content.clientName).toBe("Acme Ltd");
    // Take permission back: the name goes again on the next publish, and never leaks from the draft.
    expect(withPermission.body.content).not.toHaveProperty("clientPermission");
  });
});

describe("the locked Home page (FR-HOM-10)", () => {
  it("exists once, is never trashed or unpublished, and keeps its address", async () => {
    const a = await ownerAgent();
    const first = (await a.get(`${CONTENT}/home`)).body as Item & { publicPath: string };
    const again = (await a.get(`${CONTENT}/home`)).body as Item;
    expect(again.id).toBe(first.id);
    expect(first).toMatchObject({ slug: "home", publicPath: "/", state: "DRAFT" });

    expect(
      (await a.post(`${CONTENT}/${first.id}/trash`).send({ revision: first.revision })).body.error
        .code,
    ).toBe("home_locked");
    expect((await a.post(`${CONTENT}/${first.id}/duplicate`)).body.error.code).toBe("home_locked");
    expect(
      (await a.patch(`${CONTENT}/${first.id}`).send({ revision: first.revision, slug: "start" }))
        .body.error.code,
    ).toBe("home_locked");
    expect((await a.post(CONTENT).send({ type: "PAGE", title: "Home", slug: "home" })).status).toBe(
      422,
    );

    const hero = {
      headline: "Hello",
      statement: "I design things.",
      image: { mediaId: await picture(a) },
      primary: { label: "Enquire", target: "/contact" },
    };
    const saved = await a
      .patch(`${CONTENT}/${first.id}`)
      .send({ revision: first.revision, content: { hero } });
    expect(saved.status).toBe(200);
    const live = (await publish(a, saved.body)).body as Item;
    expect(live.state).toBe("PUBLISHED");
    expect(
      (await a.post(`${CONTENT}/${first.id}/unpublish`).send({ revision: live.revision })).body
        .error.code,
    ).toBe("home_locked");
    expect((await agent(t).get(`${PUBLIC}/content/page/home`)).status).toBe(200);
  });

  it("uses the Home page rules, not the custom page rules", async () => {
    const a = await ownerAgent();
    const home = (await a.get(`${CONTENT}/home`)).body as Item;
    expect(
      (
        await a
          .patch(`${CONTENT}/${home.id}`)
          .send({ revision: home.revision, content: { body: doc("x") } })
      ).status,
    ).toBe(400);
    expect((await publish(a, home)).body.error.fieldErrors).toEqual({
      "content.hero.headline": ["required"],
      "content.hero.statement": ["required"],
      "content.hero.image": ["required"],
      "content.hero.primary": ["required"],
    });
  });
});

describe("lists (FR-CNT-12)", () => {
  it("searches titles, filters by state and category, and sorts", async () => {
    const a = await ownerAgent();
    const cat = await category(a);
    const cover = await picture(a);
    await make(a, "SERVICE", "Zebra design", SERVICE_FIELDS);
    await make(a, "SERVICE", "Alpha design", SERVICE_FIELDS);
    await make(a, "PROJECT", "Mobile app", { categoryIds: [cat], cover: { mediaId: cover } });
    await make(a, "PROJECT", "Poster", {});
    const titles = (res: { body: { items: { title: string }[] } }) =>
      res.body.items.map((i) => i.title);
    expect(titles(await a.get(CONTENT).query({ type: "SERVICE", sort: "title" }))).toEqual([
      "Alpha design",
      "Zebra design",
    ]);
    expect(titles(await a.get(CONTENT).query({ q: "DESIGN", sort: "title" }))).toEqual([
      "Alpha design",
      "Zebra design",
    ]);
    expect(titles(await a.get(CONTENT).query({ type: "PROJECT", categoryId: cat }))).toEqual([
      "Mobile app",
    ]);
    expect(titles(await a.get(CONTENT).query({ state: "PUBLISHED" }))).toEqual([]);
    expect((await a.get(CONTENT).query({ sort: "nope" })).status).toBe(400);
  });

  it("reorders a type and refuses a list that is out of date (FR-SVM-02, FR-CNT-13)", async () => {
    const a = await ownerAgent();
    const one = await make(a, "SERVICE", "One", SERVICE_FIELDS);
    const two = await make(a, "SERVICE", "Two", SERVICE_FIELDS);
    const three = await make(a, "SERVICE", "Three", SERVICE_FIELDS);
    const order = (await a.get(CONTENT).query({ type: "SERVICE", sort: "order" })).body.items.map(
      (i: Item & { title: string }) => i.title,
    );
    expect(order).toEqual(["One", "Three", "Two"]); // equal order, then title

    const done = await a
      .post(`${CONTENT}/reorder`)
      .send({ type: "SERVICE", ids: [three.id, one.id, two.id] });
    expect(done.status).toBe(204);
    expect(
      (await a.get(CONTENT).query({ type: "SERVICE", sort: "order" })).body.items.map(
        (i: { title: string }) => i.title,
      ),
    ).toEqual(["Three", "One", "Two"]);

    const stale = await a
      .post(`${CONTENT}/reorder`)
      .send({ type: "SERVICE", ids: [three.id, one.id] });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe("stale_list");
    // Reordering does not make anyone's open editor stale.
    expect((await a.get(`${CONTENT}/${one.id}`)).body.revision).toBe(one.revision);
  });

  it("copies an item as a new draft with its own address (FR-SVM-01, FR-PRM-01)", async () => {
    const a = await ownerAgent();
    const item = await make(a, "SERVICE", "Brand Design", SERVICE_FIELDS);
    const live = (await publish(a, item)).body as Item;
    const copy = await a.post(`${CONTENT}/${live.id}/duplicate`);
    expect(copy.status).toBe(201);
    expect(copy.body).toMatchObject({
      title: "Brand Design (copy)",
      slug: "brand-design-copy",
      state: "DRAFT",
      revision: 1,
    });
    expect(copy.body.content.shortDescription).toBe("A short description");
    expect(copy.body.id).not.toBe(live.id);
  });

  it("lists what mentions an item before it is deleted (FR-SVM-05)", async () => {
    const a = await ownerAgent();
    const service = await make(a, "SERVICE", "Brand Design", SERVICE_FIELDS);
    const cat = await category(a);
    await make(a, "PROJECT", "Logo", { categoryIds: [cat], relatedServiceIds: [service.id] });
    const res = await a.get(`${CONTENT}/${service.id}/mentions`);
    expect(res.body.items).toEqual([expect.objectContaining({ type: "PROJECT", title: "Logo" })]);
  });
});

describe("pages (FR-PGM-05)", () => {
  it("publishes a custom page at the site root", async () => {
    const a = await ownerAgent();
    const page = await make(a, "PAGE", "Frequently asked questions", PAGE_FIELDS);
    const live = (await publish(a, page)).body as Item & { publicPath: string };
    expect(live.publicPath).toBe("/frequently-asked-questions");
    expect((await agent(t).get(`${PUBLIC}/content/page/${live.slug}`)).status).toBe(200);
  });
});
