import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MemoryBlobStore } from "../src/integrations/blob/blob-store.js";
import { MEDIA_POLICY } from "../src/config/media.js";
import {
  agent,
  buildApp,
  createOwner,
  resetDatabase,
  signedInOwner,
  type TestApp,
} from "./helpers.js";
import {
  jpeg,
  jpegWithLocation,
  paddedPng,
  pdf,
  pdfWithScript,
  pixelBomb,
  png,
  programFile,
  SAFE_SVG,
  textFile,
} from "./media-fixtures.js";

const ADMIN = "/api/v1/admin/media";
const PUBLIC = "/api/v1/public/media";

let t: TestApp;
let blob: MemoryBlobStore;

beforeAll(() => {
  t = buildApp();
  blob = t.blob as MemoryBlobStore;
});
afterAll(async () => {
  await t.prisma.$disconnect();
});
beforeEach(async () => {
  await resetDatabase(t);
  blob.files.clear();
  blob.failPuts = false;
  blob.failPutsAfter = null;
  blob.failDeletes = false;
});

type Owner = Awaited<ReturnType<typeof signedInOwner>>["agent"];
async function ownerAgent(): Promise<Owner> {
  await createOwner(t);
  return (await signedInOwner(t)).agent;
}

const upload = (a: Owner, file: Buffer, name: string, fields: Record<string, string> = {}) => {
  let req = a.post(ADMIN);
  for (const [k, v] of Object.entries(fields)) req = req.field(k, v);
  return req.attach("file", file, { filename: name });
};

async function stored(a: Owner, file: Buffer, name: string, fields: Record<string, string> = {}) {
  const res = await upload(a, file, name, fields);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as { id: string; url: string; bytes: number; files: { url: string }[] };
}

describe("who may use the library (FR-ACC-02, NFR-SEC-04)", () => {
  it("refuses every route without a session", async () => {
    const id = "00000000-0000-0000-0000-000000000000";
    for (const [method, path] of [
      ["get", ADMIN],
      ["get", `${ADMIN}/storage`],
      ["get", `${ADMIN}/${id}`],
      ["post", ADMIN],
      ["post", `${ADMIN}/${id}/replace`],
      ["patch", `${ADMIN}/${id}`],
      ["delete", `${ADMIN}/${id}`],
    ] as const) {
      expect((await agent(t)[method](path)).status, `${method} ${path}`).toBe(401);
    }
  });

  it("refuses a role without media:manage, and a request from another origin", async () => {
    await createOwner(t, "someone-else");
    const { agent: a } = await signedInOwner(t);
    expect((await a.get(ADMIN)).status).toBe(403);
    expect((await upload(a, await png(), "a.png")).status).toBe(403);

    await resetDatabase(t);
    const owner = await ownerAgent();
    const res = await owner
      .post(ADMIN)
      .set("Origin", "https://evil.example")
      .attach("file", await png(), { filename: "a.png" });
    expect(res.status).toBe(403);
    expect(blob.files.size).toBe(0);
  });
});

describe("uploading (FR-MED-01..06, FR-MED-08)", () => {
  it("stores a picture with its sizes and answers with what the library shows", async () => {
    const a = await ownerAgent();
    const item = await stored(a, await jpeg(2000, 1000), "Holiday photo.JPG", {
      title: "Holiday",
      altText: "A blue field",
    });
    expect(item).toMatchObject({
      kind: "IMAGE",
      mimeType: "image/jpeg",
      originalName: "Holiday photo.JPG",
      title: "Holiday",
      altText: "A blue field",
      width: 2000,
      height: 1000,
      readyForPublic: true,
    });
    // original + 320, 640, 960, 1280, 1920 -> six files, all in storage, and the size is their sum.
    expect(item.files).toHaveLength(6);
    expect(blob.files.size).toBe(6);
    const total = [...blob.files.values()].reduce((sum, f) => sum + f.body.length, 0);
    expect(item.bytes).toBe(total);
    expect([...blob.files.keys()].every((k) => k.startsWith(`media/${item.id}/g1/`))).toBe(true);
    expect([...blob.files.values()].filter((f) => f.contentType === "image/webp")).toHaveLength(5);
  });

  it("removes location data from what is stored, not just from what is shown (AC-MED-2)", async () => {
    const a = await ownerAgent();
    await stored(a, await jpegWithLocation(), "phone.jpg");
    expect(blob.files.size).toBeGreaterThan(0);
    for (const file of blob.files.values()) {
      expect(file.body.includes("GPS")).toBe(false);
      expect(file.body.includes("Exif")).toBe(false);
      expect(file.body.includes("TestCam")).toBe(false);
    }
  });

  it("refuses a file by what it is, not what it is called (AC-MED-1)", async () => {
    const a = await ownerAgent();
    for (const [file, name] of [
      [textFile(), "holiday.jpg"],
      [programFile(), "photo.png"],
      [Buffer.from("<html><script>alert(1)</script></html>"), "logo.svg"],
    ] as const) {
      const res = await upload(a, file, name);
      expect(res.status, name).toBe(415);
      expect(res.body.error.code).toBe("unsupported_type");
      expect(res.body.error.message).toContain("JPEG, PNG");
    }
    expect(blob.files.size).toBe(0);
    expect(await t.prisma.mediaAsset.count()).toBe(0);
  });

  it("refuses damaged pictures, decompression bombs, and PDFs with scripts, saving nothing", async () => {
    const a = await ownerAgent();
    const whole = await jpeg(400, 400);
    expect((await upload(a, whole.subarray(0, 300), "cut.jpg")).body.error.code).toBe(
      "invalid_image",
    );
    expect((await upload(a, await pixelBomb(), "bomb.png")).body.error.code).toBe(
      "image_too_large",
    );
    expect((await upload(a, pdfWithScript(), "form.pdf")).body.error.code).toBe("pdf_rejected");
    expect(blob.files.size).toBe(0);
    expect(await t.prisma.mediaAsset.count()).toBe(0);
  });

  it("stops files over the size limit while they arrive (FR-MED-02)", async () => {
    const a = await ownerAgent();
    const tooBig = await paddedPng(MEDIA_POLICY.documentMaxBytes + 1024);
    const res = await upload(a, tooBig, "huge.png");
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe("file_too_large");

    // A picture over the picture limit but under the document limit is refused as a picture.
    const mid = await paddedPng(MEDIA_POLICY.imageMaxBytes + 1024);
    const second = await upload(a, mid, "big.png");
    expect(second.status).toBe(413);
    expect(second.body.error.message).toMatch(/Pictures can be up to 10 MB/);
    expect(blob.files.size).toBe(0);
  });

  it("accepts a PDF and cleans an SVG (FR-MED-03)", async () => {
    const a = await ownerAgent();
    const doc = await stored(a, pdf(), "brochure.pdf");
    expect(doc).toMatchObject({ kind: "DOCUMENT", mimeType: "application/pdf", thumbUrl: null });

    const dirty = SAFE_SVG.replace("<rect", '<script>alert(1)</script><rect onclick="x()"');
    const svg = await stored(a, Buffer.from(dirty), "logo.svg");
    expect(svg).toMatchObject({
      kind: "VECTOR",
      mimeType: "image/svg+xml",
      width: 120,
      height: 80,
    });
    const saved = [...blob.files.entries()].find(([k]) => k.includes(svg.id))![1];
    expect(saved.contentType).toBe("image/svg+xml");
    expect(saved.body.toString()).not.toMatch(/script|onclick/);
  });

  it("refuses unknown fields and a missing file", async () => {
    const a = await ownerAgent();
    expect((await a.post(ADMIN).send({ title: "x" })).status).toBe(415);
    const none = await a
      .post(ADMIN)
      .field("title", "x")
      .field("other", "y")
      .attach("x", Buffer.alloc(0), "e");
    expect(none.status).toBe(400);
    const extra = await upload(a, await png(), "a.png", { surprise: "1" });
    expect(extra.status).toBe(400);
  });

  it("keeps only the file's own name, never a path, and records no name in the audit log", async () => {
    const a = await ownerAgent();
    const item = await stored(a, await png(), "..\\..\\evil/Secret Plans.png");
    expect((item as unknown as { originalName: string }).originalName).toBe("Secret Plans.png");
    const entry = await t.prisma.auditEntry.findFirst({ where: { action: "media.uploaded" } });
    expect(entry).toMatchObject({ objectType: "media", objectId: item.id, outcome: "success" });
    expect(JSON.stringify(entry)).not.toContain("Secret");
  });
});

describe("storage trouble (FR-ERR-03)", () => {
  it("tells the Owner and leaves nothing half-saved when storage is down", async () => {
    const a = await ownerAgent();
    blob.failPuts = true;
    const res = await upload(a, await jpeg(2000, 1000), "a.jpg");
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe("storage_unavailable");
    expect(await t.prisma.mediaAsset.count()).toBe(0);
    expect(blob.files.size).toBe(0);
  });

  it("removes the files already stored when a later one fails", async () => {
    const a = await ownerAgent();
    blob.failPutsAfter = 3;
    const res = await upload(a, await jpeg(2000, 1000), "a.jpg");
    expect(res.status).toBe(503);
    await t.media.jobs.settle();
    expect(blob.files.size).toBe(0);
    expect(await t.prisma.mediaAsset.count()).toBe(0);
  });

  it("keeps the rest of the library working while storage is down", async () => {
    const a = await ownerAgent();
    const item = await stored(a, await png(), "a.png");
    blob.failPuts = true;
    expect((await a.get(ADMIN)).status).toBe(200);
    expect((await a.get(`${ADMIN}/${item.id}`)).status).toBe(200);
    expect((await a.patch(`${ADMIN}/${item.id}`).send({ caption: "still works" })).status).toBe(
      200,
    );
  });
});

describe("finding and editing (FR-MED-07, FR-MED-09)", () => {
  it("lists newest first, searches names and text, filters by kind, and pages", async () => {
    const a = await ownerAgent();
    const first = await stored(a, await png(), "team.png", { title: "Team photo" });
    const second = await stored(a, pdf(), "price-list.pdf", { title: "Prices" });
    const third = await stored(a, await png(), "office.png", { altText: "The team office" });

    const all = await a.get(ADMIN);
    expect(all.body.items.map((i: { id: string }) => i.id)).toEqual([
      third.id,
      second.id,
      first.id,
    ]);
    expect((await a.get(`${ADMIN}?q=TEAM`)).body.items).toHaveLength(2);
    expect(
      (await a.get(`${ADMIN}?kind=DOCUMENT`)).body.items.map((i: { id: string }) => i.id),
    ).toEqual([second.id]);
    const page = await a.get(`${ADMIN}?limit=2`);
    expect(page.body.items).toHaveLength(2);
    const before = page.body.items[1].createdAt as string;
    const next = await a.get(`${ADMIN}?limit=2&before=${encodeURIComponent(before)}`);
    expect(next.body.items.map((i: { id: string }) => i.id)).toEqual([first.id]);
    expect((await a.get(`${ADMIN}?kind=NOPE`)).status).toBe(400);
  });

  it("edits the details, marks decorative, and says whether it may be used publicly", async () => {
    const a = await ownerAgent();
    const item = await stored(a, await png(), "a.png");
    expect((await a.get(`${ADMIN}/${item.id}`)).body.item.readyForPublic).toBe(false);

    const edited = await a.patch(`${ADMIN}/${item.id}`).send({ altText: "A box", title: "Box" });
    expect(edited.body).toMatchObject({ altText: "A box", title: "Box", readyForPublic: true });
    const decorative = await a
      .patch(`${ADMIN}/${item.id}`)
      .send({ altText: null, decorative: true });
    expect(decorative.body).toMatchObject({ decorative: true, readyForPublic: true });
    const reset = await a.patch(`${ADMIN}/${item.id}`).send({ decorative: false, altText: null });
    expect(reset.body.readyForPublic).toBe(false);

    expect((await a.patch(`${ADMIN}/${item.id}`).send({ title: "x".repeat(101) })).status).toBe(
      400,
    );
    expect((await a.patch(`${ADMIN}/${item.id}`).send({ bytes: 1 })).status).toBe(400);
    expect((await a.patch(`${ADMIN}/${item.id}`).send({})).status).toBe(400);
    expect((await a.patch(`${ADMIN}/not-an-id`).send({ caption: "x" })).status).toBe(404);
  });

  it("gives visitors only what a page needs (FR-MED-07)", async () => {
    const a = await ownerAgent();
    const item = await stored(a, await png(), "secret-name.png", {
      altText: "A box",
      title: "Internal",
    });
    const res = await agent(t).get(`${PUBLIC}/${item.id}`);
    expect(res.status).toBe(200);
    expect(Object.keys(res.body).sort()).toEqual(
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
    expect(res.body.alt).toBe("A box");
    expect(JSON.stringify(res.body)).not.toMatch(/secret-name|Internal|uploadedBy/);
    await a.patch(`${ADMIN}/${item.id}`).send({ decorative: true });
    expect((await agent(t).get(`${PUBLIC}/${item.id}`)).body.alt).toBe("");
    expect((await agent(t).get(`${PUBLIC}/not-an-id`)).status).toBe(404);
  });
});

describe("replacing (FR-MED-09)", () => {
  it("keeps the item and its details, swaps the files, and removes the old ones", async () => {
    const a = await ownerAgent();
    const item = await stored(a, await jpeg(2000, 1000), "old.jpg", {
      altText: "Old alt",
      title: "Cover",
    });
    const oldKeys = [...blob.files.keys()];

    const res = await a
      .post(`${ADMIN}/${item.id}/replace`)
      .attach("file", await png(300, 200), { filename: "new.png" });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).toMatchObject({
      id: item.id,
      mimeType: "image/png",
      originalName: "new.png",
      altText: "Old alt",
      title: "Cover",
      width: 300,
      height: 200,
    });
    await t.media.jobs.settle();
    for (const key of oldKeys) expect(blob.files.has(key), key).toBe(false);
    expect([...blob.files.keys()].every((k) => k.startsWith(`media/${item.id}/g2/`))).toBe(true);
    expect(res.body.url).not.toBe(item.url);
    expect(await t.prisma.auditEntry.count({ where: { action: "media.replaced" } })).toBe(1);
  });

  it("only swaps a file for one of the same kind", async () => {
    const a = await ownerAgent();
    const item = await stored(a, await png(), "a.png");
    const res = await a
      .post(`${ADMIN}/${item.id}/replace`)
      .attach("file", pdf(), { filename: "a.pdf" });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("kind_mismatch");
    expect((await a.get(`${ADMIN}/${item.id}`)).body.item.mimeType).toBe("image/png");
  });

  it("keeps the old file when the new one is refused or cannot be stored", async () => {
    const a = await ownerAgent();
    const item = await stored(a, await png(), "a.png");
    const keys = [...blob.files.keys()].sort();
    expect(
      (
        await a
          .post(`${ADMIN}/${item.id}/replace`)
          .attach("file", textFile(), { filename: "x.png" })
      ).status,
    ).toBe(415);
    blob.failPuts = true;
    expect(
      (
        await a
          .post(`${ADMIN}/${item.id}/replace`)
          .attach("file", await png(50, 50), { filename: "x.png" })
      ).status,
    ).toBe(503);
    await t.media.jobs.settle();
    expect([...blob.files.keys()].sort()).toEqual(keys);
    expect((await a.get(`${ADMIN}/${item.id}`)).body.item.originalName).toBe("a.png");
  });
});

describe("deleting (FR-MED-09, IR-05)", () => {
  it("removes an unused item and its files, and records it", async () => {
    const a = await ownerAgent();
    const item = await stored(a, await png(), "a.png");
    expect((await a.delete(`${ADMIN}/${item.id}`)).status).toBe(204);
    await t.media.jobs.settle();
    expect(blob.files.size).toBe(0);
    expect((await a.get(`${ADMIN}/${item.id}`)).status).toBe(404);
    expect(await t.prisma.auditEntry.count({ where: { action: "media.deleted" } })).toBe(1);
    expect((await a.delete(`${ADMIN}/${item.id}`)).status).toBe(404);
  });

  it("refuses to delete an item that content uses, and says where", async () => {
    const a = await ownerAgent();
    const item = await stored(a, await png(), "a.png");
    const created = await a
      .post("/api/v1/admin/content")
      .send({ type: "SERVICE", title: "Brand Design", content: { image: { mediaId: item.id } } });
    expect(created.status).toBe(201);

    const res = await a.delete(`${ADMIN}/${item.id}`);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("in_use");
    expect(res.body.error.details.usages).toEqual([
      expect.objectContaining({
        type: "content",
        id: created.body.id,
        label: "Brand Design",
        contentType: "SERVICE",
      }),
    ]);
    expect(blob.files.size).toBeGreaterThan(0);

    const detail = await a.get(`${ADMIN}/${item.id}`);
    expect(detail.body.usages).toHaveLength(1);

    // Once the reference is taken out, it can go.
    const updated = await a
      .patch(`/api/v1/admin/content/${created.body.id}`)
      .send({ revision: created.body.revision, content: {} });
    expect(updated.status).toBe(200);
    expect((await a.delete(`${ADMIN}/${item.id}`)).status).toBe(204);
  });

  it("also counts a live (published) copy and a site setting as use", async () => {
    const a = await ownerAgent();
    const item = await stored(a, await png(), "a.png", { altText: "A box" });
    const created = await a
      .post("/api/v1/admin/content")
      .send({ type: "SERVICE", title: "Live one", content: { image: { mediaId: item.id } } });
    await t.prisma
      .$executeRaw`UPDATE content_item SET draft = '{}'::jsonb WHERE id = ${created.body.id}`;
    const version = await t.prisma.contentVersion.create({
      data: {
        itemId: created.body.id,
        number: 1,
        reason: "publish",
        content: { image: { mediaId: item.id } },
        title: "Live one",
        slug: "live-one",
      },
    });
    await t.prisma.contentItem.update({
      where: { id: created.body.id },
      data: { publishedVersionId: version.id },
    });
    expect((await a.delete(`${ADMIN}/${item.id}`)).status).toBe(409);

    await t.prisma.contentItem.update({
      where: { id: created.body.id },
      data: { publishedVersionId: null },
    });
    await t.prisma.siteSetting.create({
      data: { key: "site", value: { brand: { mediaId: item.id } } },
    });
    const res = await a.delete(`${ADMIN}/${item.id}`);
    expect(res.status).toBe(409);
    expect(res.body.error.details.usages).toEqual([
      expect.objectContaining({ type: "setting", id: "site" }),
    ]);
  });
});

describe("the storage meter (FR-MED-10)", () => {
  it("adds up what is stored and what is left", async () => {
    const a = await ownerAgent();
    const empty = await a.get(`${ADMIN}/storage`);
    expect(empty.body).toEqual({
      usedBytes: 0,
      limitBytes: MEDIA_POLICY.storageLimitBytes,
      remainingBytes: MEDIA_POLICY.storageLimitBytes,
      items: 0,
    });
    const one = await stored(a, await jpeg(1000, 500), "a.jpg");
    const two = await stored(a, pdf(), "a.pdf");
    const res = await a.get(`${ADMIN}/storage`);
    expect(res.body.usedBytes).toBe(one.bytes + two.bytes);
    expect(res.body.items).toBe(2);
    expect(res.body.remainingBytes).toBe(MEDIA_POLICY.storageLimitBytes - one.bytes - two.bytes);
  });
});
