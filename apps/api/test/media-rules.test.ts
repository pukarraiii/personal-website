import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MEDIA_POLICY } from "../src/config/media.js";
import { buildApp, createOwner, resetDatabase, signedInOwner, type TestApp } from "./helpers.js";
import { SERVICE_FIELDS, doc as textDoc } from "./content-fixtures.js";
import { pdf, png } from "./media-fixtures.js";

/** A description that is a paragraph followed by these pictures. */
const richImages = (ids: string[]) => ({
  type: "doc",
  content: [
    ...textDoc("Full description.").content,
    ...ids.map((mediaId) => ({ type: "image", attrs: { mediaId } })),
  ],
});

const MEDIA = "/api/v1/admin/media";
const CONTENT = "/api/v1/admin/content";
const SETTINGS = "/api/v1/admin/settings";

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
async function image(a: Owner, fields: Record<string, string> = {}) {
  let req = a.post(MEDIA);
  for (const [k, v] of Object.entries(fields)) req = req.field(k, v);
  const res = await req.attach("file", await png(), { filename: "a.png" });
  expect(res.status).toBe(201);
  return res.body.id as string;
}
async function service(a: Owner, content: Record<string, unknown>) {
  const res = await a
    .post(CONTENT)
    .send({ type: "SERVICE", title: "Brand Design", content: { ...SERVICE_FIELDS, ...content } });
  expect(res.status).toBe(201);
  return res.body as { id: string; revision: number };
}
const publish = (a: Owner, item: { id: string; revision: number }) =>
  a.post(`${CONTENT}/${item.id}/publish`).send({ revision: item.revision });

describe("publishing with pictures (FR-MED-07, FR-CNT-10)", () => {
  it("blocks publishing while a picture has no alternative text, naming the field", async () => {
    const a = await ownerAgent();
    const id = await image(a);
    const item = await service(a, { image: { mediaId: id } });
    const res = await publish(a, item);
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("publish_blocked");
    expect(res.body.error.fieldErrors).toEqual({ "content.image": ["media_alt_missing"] });
    expect((await a.get(`${CONTENT}/${item.id}`)).body.state).toBe("DRAFT");
  });

  it("allows it once the picture has alternative text, or is marked decorative", async () => {
    const a = await ownerAgent();
    const withAlt = await image(a);
    const first = await service(a, { image: { mediaId: withAlt } });
    await a.patch(`${MEDIA}/${withAlt}`).send({ altText: "A blue box" });
    expect((await publish(a, first)).status).toBe(200);

    const decorative = await image(a);
    const second = await service(a, { description: richImages([decorative]) });
    expect((await publish(a, second)).status).toBe(422);
    await a.patch(`${MEDIA}/${decorative}`).send({ decorative: true });
    expect((await publish(a, second)).status).toBe(200);
  });

  it("blocks a picture that is not in the library, and names each field", async () => {
    const a = await ownerAgent();
    const item = await service(a, {
      image: { mediaId: "11111111-2222-4333-8444-555555555555" },
      description: richImages([await image(a, { altText: "ok" }), await image(a)]),
    });
    const res = await publish(a, item);
    expect(res.body.error.fieldErrors).toEqual({
      "content.image": ["media_missing"],
      "content.description": ["media_alt_missing"],
    });
  });

  it("does not ask a document for alternative text", async () => {
    const a = await ownerAgent();
    const doc = await a.post(MEDIA).attach("file", pdf(), { filename: "a.pdf" });
    const item = await service(a, { description: richImages([doc.body.id]) });
    expect((await publish(a, item)).status).toBe(200);
  });

  it("refuses to schedule an incomplete item, and a due item that became incomplete goes back to Draft", async () => {
    const a = await ownerAgent();
    const id = await image(a, { altText: "A box" });
    const item = await service(a, { image: { mediaId: id } });
    const when = new Date(Date.now() + 3_600_000).toISOString();
    const ok = await a
      .post(`${CONTENT}/${item.id}/schedule`)
      .send({ revision: item.revision, scheduledFor: when });
    expect(ok.status).toBe(200);

    // The alternative text is taken away before the time comes.
    await a.patch(`${MEDIA}/${id}`).send({ altText: null });
    await t.prisma.contentItem.update({
      where: { id: item.id },
      data: { scheduledFor: new Date(Date.now() - 1000) },
    });
    expect(await t.content.publishDue()).toBe(0);
    expect((await a.get(`${CONTENT}/${item.id}`)).body.state).toBe("DRAFT");

    const second = await service(a, { image: { mediaId: id } });
    const refused = await a
      .post(`${CONTENT}/${second.id}/schedule`)
      .send({ revision: second.revision, scheduledFor: when });
    expect(refused.status).toBe(422);
  });
});

describe("brand mark and site icon (FR-SET-01)", () => {
  it("saves a ready picture, keeps it when only the name changes, and shows it publicly", async () => {
    const a = await ownerAgent();
    const id = await image(a, { altText: "Our mark" });
    const saved = await a
      .put(`${SETTINGS}/site`)
      .send({ name: "Pukar", brandMark: { mediaId: id } });
    expect(saved.status).toBe(200);
    expect(saved.body.value.brandMark).toEqual({ mediaId: id });

    // The form that only knows the name must not clear it.
    const renamed = await a.put(`${SETTINGS}/site`).send({ name: "Pukar Raut" });
    expect(renamed.body.value).toMatchObject({ name: "Pukar Raut", brandMark: { mediaId: id } });

    const pub = await a.get("/api/v1/public/settings");
    expect(pub.body.settings.brand.brandMark).toMatchObject({ id, alt: "Our mark" });
    expect(pub.body.settings.brand.siteIcon).toBeNull();

    // In use, so it cannot be deleted; clearing it frees the item.
    expect((await a.delete(`${MEDIA}/${id}`)).status).toBe(409);
    await a.put(`${SETTINGS}/site`).send({ name: "Pukar Raut", brandMark: null });
    expect((await a.delete(`${MEDIA}/${id}`)).status).toBe(204);
  });

  it("refuses a missing item, a document, and a picture without alternative text", async () => {
    const a = await ownerAgent();
    const doc = (await a.post(MEDIA).attach("file", pdf(), { filename: "a.pdf" })).body.id;
    const bare = await image(a);
    const put = (body: object) => a.put(`${SETTINGS}/site`).send({ name: "X", ...body });
    expect(
      (await put({ brandMark: { mediaId: "11111111-2222-4333-8444-555555555555" } })).body.error
        .fieldErrors,
    ).toEqual({ brandMark: ["media_missing"] });
    expect((await put({ siteIcon: { mediaId: doc } })).body.error.fieldErrors).toEqual({
      siteIcon: ["media_not_image"],
    });
    expect((await put({ brandMark: { mediaId: bare } })).body.error.fieldErrors).toEqual({
      brandMark: ["media_alt_missing"],
    });
    expect((await put({ brandMark: { mediaId: "nope" } })).status).toBe(400);
  });
});

describe("storage alert (FR-DSH-05)", () => {
  it("appears on the Overview at 80 percent and not before", async () => {
    const a = await ownerAgent();
    const used = (await a.get(`${MEDIA}/storage`)).body.usedBytes;
    expect(used).toBe(0);
    expect((await a.get("/api/v1/admin/overview")).body.alerts).toEqual([]);

    const item = await image(a);
    const bytes = (await a.get(`${MEDIA}/${item}`)).body.item.bytes as number;
    // Make the item look big, as if the library were 85 percent full.
    await t.prisma.mediaAsset.update({
      where: { id: item },
      data: { bytes: Math.ceil(MEDIA_POLICY.storageLimitBytes * 0.85) },
    });
    const { alerts } = (await a.get("/api/v1/admin/overview")).body;
    expect(alerts).toEqual([
      expect.objectContaining({ id: "storage.near_limit", severity: "warning", count: 85 }),
    ]);

    await t.prisma.mediaAsset.update({
      where: { id: item },
      data: { bytes: Math.floor(MEDIA_POLICY.storageLimitBytes * 0.79) },
    });
    expect((await a.get("/api/v1/admin/overview")).body.alerts).toEqual([]);
    await t.prisma.mediaAsset.update({
      where: { id: item },
      data: { bytes: MEDIA_POLICY.storageLimitBytes },
    });
    expect((await a.get("/api/v1/admin/overview")).body.alerts[0]).toMatchObject({
      severity: "error",
      count: 100,
    });
    expect(bytes).toBeGreaterThan(0);
  });
});
