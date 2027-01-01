import { CONTENT_STATES, CONTENT_TYPES } from "@app/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ContentState, ContentType } from "../src/generated/prisma/enums.js";
import {
  agent,
  buildApp,
  createOwner,
  FakeClock,
  resetDatabase,
  signedInOwner,
  type TestApp,
} from "./helpers.js";
import { SERVICE_FIELDS } from "./content-fixtures.js";

const ADMIN = "/api/v1/admin/content";
const PUBLIC = "/api/v1/public";

let t: TestApp;
let clock: FakeClock;
const refreshed: string[][] = [];

beforeAll(() => {
  clock = new FakeClock();
  t = buildApp({}, undefined, { clock, afterCommit: (tags) => refreshed.push(tags) });
});
afterAll(async () => {
  await t.prisma.$disconnect();
});
beforeEach(async () => {
  await resetDatabase(t);
  clock.set(new Date("2026-12-30T10:00:00.000Z"));
  refreshed.length = 0;
});

type Owner = Awaited<ReturnType<typeof signedInOwner>>["agent"];
async function ownerAgent(): Promise<Owner> {
  await createOwner(t);
  return (await signedInOwner(t)).agent;
}

async function create(a: Owner, body: Record<string, unknown> = {}) {
  const res = await a.post(ADMIN).send({
    type: "SERVICE",
    content: body["type"] === "SERVICE" || body["type"] === undefined ? SERVICE_FIELDS : {},
    title: "Brand Design",
    ...body,
  });
  expect(res.status).toBe(201);
  return res.body as { id: string; revision: number; slug: string; state: string };
}
const act = (a: Owner, id: string, action: string, body: object) =>
  a.post(`${ADMIN}/${id}/${action}`).send(body);

describe("the lists in the code match the database enums", () => {
  it("has the same states and types (packages/CLAUDE.md rule 4)", () => {
    expect(Object.values(ContentState)).toEqual([...CONTENT_STATES]);
    expect(Object.values(ContentType)).toEqual([...CONTENT_TYPES]);
  });
});

describe("access control (FR-ACC-02..05)", () => {
  it("refuses content routes without a session, whatever the method", async () => {
    for (const [method, path] of [
      ["get", ADMIN],
      ["post", ADMIN],
      ["get", `${ADMIN}/00000000-0000-0000-0000-000000000000`],
      ["get", `${ADMIN}/00000000-0000-0000-0000-000000000000/preview`],
    ] as const) {
      expect((await agent(t)[method](path)).status).toBe(401);
    }
  });

  it("refuses a role without content:manage, and a request from another origin", async () => {
    await createOwner(t, "someone-else");
    const { agent: a } = await signedInOwner(t);
    expect((await a.get(ADMIN)).status).toBe(403);

    await resetDatabase(t);
    const owner = await ownerAgent();
    const res = await owner.post(ADMIN).set("Origin", "https://evil.example").send({});
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("untrusted_origin");
  });

  it("answers an unknown or malformed id like any other missing item", async () => {
    const a = await ownerAgent();
    for (const id of ["00000000-0000-0000-0000-000000000000", "not-an-id"]) {
      const res = await a.get(`${ADMIN}/${id}`);
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe("not_found");
    }
  });
});

describe("creating items (FR-PGM-08, DR-01)", () => {
  it("starts a draft with a slug proposed from the title, unique among items of that type", async () => {
    const a = await ownerAgent();
    const first = await create(a);
    expect(first).toMatchObject({ state: "DRAFT", revision: 1, slug: "brand-design" });
    const second = await create(a);
    expect(second.slug).toBe("brand-design-2");
    const otherType = await create(a, { type: "PROJECT" });
    expect(otherType.slug).toBe("brand-design");
    const proposal = await a
      .get(`${ADMIN}/slug-proposal`)
      .query({ type: "SERVICE", title: "Brand Design" });
    expect(proposal.body.slug).toBe("brand-design-3");
  });

  it("refuses a slug already taken in that type, and a reserved page address", async () => {
    const a = await ownerAgent();
    await create(a, { slug: "web" });
    const taken = await a
      .post(ADMIN)
      .send({ type: "SERVICE", content: SERVICE_FIELDS, title: "Other", slug: "web" });
    expect(taken.status).toBe(409);
    expect(taken.body.error.code).toBe("slug_taken");

    const reserved = await a.post(ADMIN).send({ type: "PAGE", title: "Admin", slug: "admin" });
    expect(reserved.status).toBe(422);
    expect(reserved.body.error.code).toBe("slug_reserved");
    expect(
      (
        await a
          .post(ADMIN)
          .send({ type: "SERVICE", content: SERVICE_FIELDS, title: "x", slug: "admin" })
      ).status,
    ).toBe(201);
  });

  it("validates strictly and names the field", async () => {
    const a = await ownerAgent();
    const bad = await a
      .post(ADMIN)
      .send({ type: "SERVICE", content: SERVICE_FIELDS, title: "", state: "PUBLISHED" });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe("invalid_request");
    expect((await a.post(ADMIN).send({ type: "NOPE", title: "x" })).status).toBe(400);
    expect((await a.get(`${ADMIN}?limit=9999`)).status).toBe(400);
    expect((await a.get(`${ADMIN}?unknown=1`)).status).toBe(400);
  });
});

describe("publishing and what visitors see (FR-CNT-01, 02, BR-01)", () => {
  it("shows nothing before publication and the live copy after", async () => {
    const a = await ownerAgent();
    const item = await create(a, { content: { ...SERVICE_FIELDS, shortDescription: "First" } });
    expect((await agent(t).get(`${PUBLIC}/content/service/${item.slug}`)).status).toBe(404);
    expect((await agent(t).get(`${PUBLIC}/content/service`)).body.items).toHaveLength(0);

    const published = await act(a, item.id, "publish", { revision: item.revision });
    expect(published.status).toBe(200);
    expect(published.body.state).toBe("PUBLISHED");
    expect(published.body.publishedAt).toBe("2026-12-30T10:00:00.000Z");

    const live = await agent(t).get(`${PUBLIC}/content/service/${item.slug}`);
    expect(live.status).toBe(200);
    expect(live.body).toMatchObject({
      title: "Brand Design",
      content: { ...SERVICE_FIELDS, shortDescription: "First" },
    });
    expect(JSON.stringify(live.body)).not.toMatch(/revision|draft|state/i);
    expect((await agent(t).get(`${PUBLIC}/content/service`)).body.items).toHaveLength(1);
  });

  it("keeps showing the old text while a published item is edited, until it is published again", async () => {
    const a = await ownerAgent();
    const item = await create(a, { content: { ...SERVICE_FIELDS, shortDescription: "Old" } });
    const v1 = await act(a, item.id, "publish", { revision: item.revision });

    const edited = await a.patch(`${ADMIN}/${item.id}`).send({
      revision: v1.body.revision,
      title: "New title",
      content: { ...SERVICE_FIELDS, shortDescription: "New" },
    });
    expect(edited.body).toMatchObject({
      state: "PUBLISHED",
      hasDraftChanges: true,
      title: "New title",
    });

    const seen = await agent(t).get(`${PUBLIC}/content/service/${item.slug}`);
    expect(seen.body).toMatchObject({
      title: "Brand Design",
      content: { ...SERVICE_FIELDS, shortDescription: "Old" },
    });

    const again = await act(a, item.id, "publish", { revision: edited.body.revision });
    expect(again.body.hasDraftChanges).toBe(false);
    const after = await agent(t).get(`${PUBLIC}/content/service/${item.slug}`);
    expect(after.body).toMatchObject({
      title: "New title",
      content: { ...SERVICE_FIELDS, shortDescription: "New" },
    });
  });

  it("refuses to publish an item that is not complete, and says which field (FR-CNT-10)", async () => {
    const a = await ownerAgent();
    const item = await create(a);
    await t.prisma.contentItem.update({ where: { id: item.id }, data: { title: " " } });
    const res = await act(a, item.id, "publish", { revision: item.revision });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("publish_blocked");
    expect(res.body.error.fieldErrors.title).toContain("required");
    expect(refreshed).toHaveLength(0);
  });

  it("previews the working copy for a signed-in owner only (FR-CNT-03)", async () => {
    const a = await ownerAgent();
    const item = await create(a, {
      content: { ...SERVICE_FIELDS, shortDescription: "Secret draft" },
    });
    const preview = await a.get(`${ADMIN}/${item.id}/preview`);
    expect(preview.status).toBe(200);
    expect(preview.body.content).toEqual({ ...SERVICE_FIELDS, shortDescription: "Secret draft" });
    expect((await agent(t).get(`${ADMIN}/${item.id}/preview`)).status).toBe(401);
  });
});

describe("states and transitions (FR-CNT-01, 04, 11)", () => {
  it("schedules for a future time, hides it until then, and can be unscheduled", async () => {
    const a = await ownerAgent();
    const item = await create(a);
    const past = await act(a, item.id, "schedule", {
      revision: item.revision,
      scheduledFor: "2026-12-30T09:00:00.000Z",
    });
    expect(past.status).toBe(422);
    expect(past.body.error.code).toBe("schedule_in_past");

    const ok = await act(a, item.id, "schedule", {
      revision: item.revision,
      scheduledFor: "2026-12-31T08:00:00.000Z",
    });
    expect(ok.body).toMatchObject({ state: "SCHEDULED", scheduledFor: "2026-12-31T08:00:00.000Z" });
    expect((await agent(t).get(`${PUBLIC}/content/service/${item.slug}`)).status).toBe(404);

    const back = await act(a, item.id, "unschedule", { revision: ok.body.revision });
    expect(back.body).toMatchObject({ state: "DRAFT", scheduledFor: null });
  });

  it("unpublishes: gone from the public site, and can be published again", async () => {
    const a = await ownerAgent();
    const item = await create(a);
    const live = await act(a, item.id, "publish", { revision: item.revision });
    const off = await act(a, item.id, "unpublish", { revision: live.body.revision });
    expect(off.body.state).toBe("UNPUBLISHED");
    expect((await agent(t).get(`${PUBLIC}/content/service/${item.slug}`)).status).toBe(404);
    const back = await act(a, item.id, "publish", { revision: off.body.revision });
    expect(back.body.state).toBe("PUBLISHED");
    expect((await agent(t).get(`${PUBLIC}/content/service/${item.slug}`)).status).toBe(200);
  });

  it("moves to Trash, cannot be edited there, and comes back as a Draft, never live", async () => {
    const a = await ownerAgent();
    const item = await create(a);
    const live = await act(a, item.id, "publish", { revision: item.revision });
    const trashed = await act(a, item.id, "trash", { revision: live.body.revision });
    expect(trashed.body).toMatchObject({ state: "TRASH", trashedAt: "2026-12-30T10:00:00.000Z" });
    expect((await agent(t).get(`${PUBLIC}/content/service/${item.slug}`)).status).toBe(404);

    const edit = await a
      .patch(`${ADMIN}/${item.id}`)
      .send({ revision: trashed.body.revision, title: "x" });
    expect(edit.status).toBe(409);
    expect(edit.body.error.code).toBe("in_trash");

    const restored = await act(a, item.id, "restore", { revision: trashed.body.revision });
    expect(restored.body).toMatchObject({ state: "DRAFT", trashedAt: null });
    expect((await agent(t).get(`${PUBLIC}/content/service/${item.slug}`)).status).toBe(404);
  });

  it("refuses every move the lifecycle does not allow", async () => {
    const a = await ownerAgent();
    const draft = await create(a);
    const trashed = await act(a, (await create(a, { title: "Gone" })).id, "trash", { revision: 1 });
    const live = await create(a, { title: "Live" });
    const published = await act(a, live.id, "publish", { revision: live.revision });

    const refused: [string, string, object][] = [
      [draft.id, "unpublish", { revision: draft.revision }],
      [draft.id, "unschedule", { revision: draft.revision }],
      [draft.id, "restore", { revision: draft.revision }],
      [trashed.body.id, "publish", { revision: trashed.body.revision }],
      [trashed.body.id, "trash", { revision: trashed.body.revision }],
      [
        live.id,
        "schedule",
        { revision: published.body.revision, scheduledFor: "2026-12-31T08:00:00.000Z" },
      ],
    ];
    for (const [id, action, body] of refused) {
      const res = await act(a, id, action, body);
      expect([409, 422], `${action}: ${res.status}`).toContain(res.status);
    }
  });
});

describe("two editors (FR-CNT-13)", () => {
  it("refuses a save made from an older revision and says what the current one is", async () => {
    const a = await ownerAgent();
    const item = await create(a);
    const first = await a.patch(`${ADMIN}/${item.id}`).send({ revision: 1, title: "First editor" });
    expect(first.status).toBe(200);
    expect(first.body.revision).toBe(2);

    const stale = await a
      .patch(`${ADMIN}/${item.id}`)
      .send({ revision: 1, title: "Second editor" });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe("conflict");
    expect(stale.body.error.details.currentRevision).toBe(2);
    expect((await a.get(`${ADMIN}/${item.id}`)).body.title).toBe("First editor");

    const staleTransition = await act(a, item.id, "publish", { revision: 1 });
    expect(staleTransition.status).toBe(409);
  });

  it("lets only one of two simultaneous saves win", async () => {
    const a = await ownerAgent();
    const item = await create(a);
    const results = await Promise.all([
      a.patch(`${ADMIN}/${item.id}`).send({ revision: 1, title: "A" }),
      a.patch(`${ADMIN}/${item.id}`).send({ revision: 1, title: "B" }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  });
});

describe("versions (FR-CNT-06, 07, 08)", () => {
  it("keeps a version on save and publish, but not on autosave", async () => {
    const a = await ownerAgent();
    const item = await create(a);
    let revision = item.revision;
    const auto = await a
      .patch(`${ADMIN}/${item.id}`)
      .send({ revision, title: "Autosaved", source: "autosave" });
    revision = auto.body.revision;
    expect((await a.get(`${ADMIN}/${item.id}/versions`)).body.versions).toHaveLength(0);

    const saved = await a.patch(`${ADMIN}/${item.id}`).send({ revision, title: "Saved" });
    await act(a, item.id, "publish", { revision: saved.body.revision });
    const { versions } = (await a.get(`${ADMIN}/${item.id}/versions`)).body;
    expect(versions.map((v: { reason: string }) => v.reason)).toEqual(["publish", "save"]);
    expect(versions[0].authorId).toBeTruthy();
  });

  it("keeps the last 20 and never drops the live one", async () => {
    const a = await ownerAgent();
    const item = await create(a);
    let revision = (await act(a, item.id, "publish", { revision: item.revision })).body.revision;
    for (let i = 1; i <= 25; i += 1) {
      const res = await a.patch(`${ADMIN}/${item.id}`).send({ revision, title: `Draft ${i}` });
      revision = res.body.revision;
    }
    const { versions } = (await a.get(`${ADMIN}/${item.id}/versions`)).body;
    const numbers = versions.map((v: { number: number }) => v.number);
    expect(numbers).toContain(1); // the live publish snapshot survives
    expect(versions.length).toBeLessThanOrEqual(21);
    expect(numbers[0]).toBe(26);
    const live = await agent(t).get(`${PUBLIC}/content/service/${item.slug}`);
    expect(live.body.title).toBe("Brand Design");
  });

  it("restores an earlier version into the working copy only, leaving the live copy alone (UC-05)", async () => {
    const a = await ownerAgent();
    const item = await create(a, { content: { ...SERVICE_FIELDS, shortDescription: "v-live" } });
    const live = await act(a, item.id, "publish", { revision: item.revision });
    const second = await a.patch(`${ADMIN}/${item.id}`).send({
      revision: live.body.revision,
      title: "Second",
      content: { ...SERVICE_FIELDS, shortDescription: "v2" },
    });
    const third = await a.patch(`${ADMIN}/${item.id}`).send({
      revision: second.body.revision,
      title: "Third",
      content: { ...SERVICE_FIELDS, shortDescription: "v3" },
    });

    const before = (await a.get(`${ADMIN}/${item.id}/versions`)).body.versions;
    const target = before.find((v: { title: string }) => v.title === "Second");
    const restored = await a
      .post(`${ADMIN}/${item.id}/versions/${target.number}/restore`)
      .send({ revision: third.body.revision });
    expect(restored.status).toBe(200);
    expect(restored.body).toMatchObject({
      title: "Second",
      content: { ...SERVICE_FIELDS, shortDescription: "v2" },
      state: "PUBLISHED",
    });
    expect(restored.body.revision).toBe(third.body.revision + 1);
    expect(restored.body.slug).toBe("brand-design");

    const seen = await agent(t).get(`${PUBLIC}/content/service/${item.slug}`);
    expect(seen.body).toMatchObject({
      title: "Brand Design",
      content: { ...SERVICE_FIELDS, shortDescription: "v-live" },
    });

    const after = (await a.get(`${ADMIN}/${item.id}/versions`)).body.versions;
    expect(after[0].reason).toBe("restore");
    expect(
      (
        await a
          .post(`${ADMIN}/${item.id}/versions/999/restore`)
          .send({ revision: restored.body.revision })
      ).status,
    ).toBe(404);
  });
});

describe("addresses and redirects (BR-06, FR-SEO-04)", () => {
  async function liveAt(a: Owner, slug: string, id?: string) {
    if (!id) {
      const item = await create(a, { slug });
      const res = await act(a, item.id, "publish", { revision: item.revision });
      return res.body as { id: string; revision: number };
    }
    return { id, revision: 0 };
  }
  const redirects = async () =>
    (await t.prisma.redirect.findMany()).map((r) => `${r.fromPath}>${r.toPath}`).sort();

  it("keeps a former address working after the slug changes and the item is published again", async () => {
    const a = await ownerAgent();
    const item = await liveAt(a, "web");
    const renamed = await a
      .patch(`${ADMIN}/${item.id}`)
      .send({ revision: item.revision, slug: "websites" });
    await act(a, item.id, "publish", { revision: renamed.body.revision });

    expect(await redirects()).toEqual(["/services/web>/services/websites"]);
    const hop = await agent(t).get(`${PUBLIC}/redirects`).query({ path: "/services/web" });
    expect(hop.body).toEqual({ toPath: "/services/websites", status: 301 });
    expect((await agent(t).get(`${PUBLIC}/content/service/websites`)).status).toBe(200);
    expect((await agent(t).get(`${PUBLIC}/content/service/web`)).status).toBe(404);
    expect((await agent(t).get(`${PUBLIC}/redirects`).query({ path: "/nothing" })).status).toBe(
      404,
    );
  });

  it("changes nothing public while the new slug is only a draft", async () => {
    const a = await ownerAgent();
    const item = await liveAt(a, "web");
    await a.patch(`${ADMIN}/${item.id}`).send({ revision: item.revision, slug: "websites" });
    expect(await redirects()).toEqual([]);
    expect((await agent(t).get(`${PUBLIC}/content/service/web`)).status).toBe(200);
  });

  it("never leaves chains or loops, however often the address changes", async () => {
    const a = await ownerAgent();
    const item = await liveAt(a, "a");
    let revision = item.revision;
    for (const slug of ["b", "c", "a", "d", "b"]) {
      const edited = await a.patch(`${ADMIN}/${item.id}`).send({ revision, slug });
      const published = await act(a, item.id, "publish", { revision: edited.body.revision });
      revision = published.body.revision;
    }
    const all = await t.prisma.redirect.findMany();
    const from = new Set(all.map((r) => r.fromPath));
    for (const r of all) {
      expect(r.fromPath).not.toBe(r.toPath);
      expect(from.has(r.toPath), `${r.fromPath} -> ${r.toPath} is a chain`).toBe(false);
      expect(r.toPath).toBe("/services/b");
    }
    expect(from.has("/services/b")).toBe(false); // the live address does not redirect away
    expect([...from].sort()).toEqual(["/services/a", "/services/c", "/services/d"]);
  });

  it("makes no redirect for types without a page of their own", async () => {
    const a = await ownerAgent();
    const item = await create(a, { type: "TESTIMONIAL", slug: "kind-words" });
    const live = await act(a, item.id, "publish", { revision: item.revision });
    const renamed = await a
      .patch(`${ADMIN}/${item.id}`)
      .send({ revision: live.body.revision, slug: "praise" });
    await act(a, item.id, "publish", { revision: renamed.body.revision });
    expect(await redirects()).toEqual([]);
  });
});

describe("audit and consistency (FR-CNT-14, FR-ERR-04)", () => {
  it("records publish, unpublish, trash and restore with who and what", async () => {
    const a = await ownerAgent();
    const item = await create(a);
    const live = await act(a, item.id, "publish", { revision: item.revision });
    const off = await act(a, item.id, "unpublish", { revision: live.body.revision });
    const trashed = await act(a, item.id, "trash", { revision: off.body.revision });
    await act(a, item.id, "restore", { revision: trashed.body.revision });

    const entries = await t.prisma.auditEntry.findMany({
      where: { objectId: item.id },
      orderBy: { createdAt: "asc" },
    });
    expect(entries.map((e) => e.action)).toEqual([
      "content.created",
      "content.published",
      "content.unpublished",
      "content.trashed",
      "content.restored",
    ]);
    expect(entries.every((e) => e.actorId && e.objectType === "content")).toBe(true);
  });

  it("changes nothing when the audit entry cannot be written", async () => {
    const a = await ownerAgent();
    const item = await create(a);
    const spy = vi.spyOn(t.audit, "recordIn").mockRejectedValueOnce(new Error("audit down"));
    const res = await act(a, item.id, "publish", { revision: item.revision });
    spy.mockRestore();
    expect(res.status).toBe(500);
    const after = await t.prisma.contentItem.findUnique({ where: { id: item.id } });
    expect(after).toMatchObject({ state: "DRAFT", revision: 1, publishedVersionId: null });
    expect(await t.prisma.contentVersion.count({ where: { itemId: item.id } })).toBe(0);
    expect(refreshed).toHaveLength(0);
  });
});

describe("telling the web app what to refresh (NFR-PER-07)", () => {
  it("names the tags only after a change that visitors can see has committed", async () => {
    const a = await ownerAgent();
    const item = await create(a);
    await a.patch(`${ADMIN}/${item.id}`).send({ revision: 1, title: "Edit" });
    expect(refreshed).toHaveLength(0); // drafts are invisible: nothing to refresh

    const live = await act(a, item.id, "publish", { revision: 2 });
    expect(refreshed).toEqual([["content", "content:service", "content:service:brand-design"]]);

    await act(a, item.id, "unpublish", { revision: live.body.revision });
    expect(refreshed).toHaveLength(2);
  });
});
