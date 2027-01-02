import { SETTING_DEFAULTS } from "@app/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  agent,
  buildApp,
  createOwner,
  resetDatabase,
  signedInOwner,
  type TestApp,
} from "./helpers.js";

const ADMIN = "/api/v1/admin/settings";
const PUBLIC = "/api/v1/public/settings";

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

const theme = { accent: "", background: "", text: "", fontId: "inter" };
const contact = { email: "", phone: "", location: "", social: [] };

describe("who may change settings (FR-ACC-02..05)", () => {
  it("refuses every settings route without a session", async () => {
    for (const [method, path] of [
      ["get", ADMIN],
      ["get", `${ADMIN}/site`],
      ["put", `${ADMIN}/site`],
    ] as const) {
      expect((await agent(t)[method](path)).status, `${method} ${path}`).toBe(401);
    }
  });

  it("refuses a role without settings:manage, and a request from another origin", async () => {
    await createOwner(t, "someone-else");
    const { agent: a } = await signedInOwner(t);
    expect((await a.get(ADMIN)).status).toBe(403);
    expect((await a.put(`${ADMIN}/site`).send({ name: "Mine" })).status).toBe(403);

    await resetDatabase(t);
    const owner = await ownerAgent();
    const res = await owner
      .put(`${ADMIN}/site`)
      .set("Origin", "https://evil.example")
      .send({ name: "X" });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("untrusted_origin");
  });
});

describe("reading and saving", () => {
  it("starts from defaults that invent nothing for the Owner", async () => {
    const a = await ownerAgent();
    const res = await a.get(ADMIN);
    expect(res.status).toBe(200);
    expect(res.body.settings).toEqual(SETTING_DEFAULTS);
    expect(res.body.settings.theme).toMatchObject({ accent: null, background: null, text: null });
    expect(res.body.settings.contact).toEqual({
      email: null,
      phone: null,
      location: null,
      social: [],
    });
  });

  it("saves each setting and returns it on the next read", async () => {
    const a = await ownerAgent();
    const site = await a.put(`${ADMIN}/site`).send({ name: "  Studio Pukar  " });
    expect(site.body.value).toEqual({ name: "Studio Pukar" });

    const saved = await a.put(`${ADMIN}/contact`).send({
      email: " hello@example.com ",
      phone: "+977 1 555 0100",
      location: "",
      social: [{ label: "LinkedIn", url: "https://www.linkedin.com/in/someone" }],
    });
    expect(saved.status).toBe(200);
    expect(saved.body.value).toMatchObject({ email: "hello@example.com", location: null });

    const locale = await a
      .put(`${ADMIN}/locale`)
      .send({ timeZone: "Asia/Kathmandu", workingDays: ["SUN", "MON"], maintenanceMode: true });
    expect(locale.status).toBe(200);

    const all = (await a.get(ADMIN)).body.settings;
    expect(all.site.name).toBe("Studio Pukar");
    expect(all.contact.social).toHaveLength(1);
    expect(all.locale).toEqual({
      timeZone: "Asia/Kathmandu",
      workingDays: ["SUN", "MON"],
      maintenanceMode: true,
    });
    expect((await a.get(`${ADMIN}/site`)).body).toEqual({
      key: "site",
      value: { name: "Studio Pukar" },
    });
  });

  it("hides profile sections and refuses an unknown or repeated section (FR-PFM-03)", async () => {
    const a = await ownerAgent();
    expect((await a.get(`${ADMIN}/profile`)).body.value).toEqual({ hidden: [] });
    const saved = await a.put(`${ADMIN}/profile`).send({ hidden: ["SKILL", "CERTIFICATION"] });
    expect(saved.status).toBe(200);
    expect((await agent(t).get(PUBLIC)).body.settings.profile).toEqual({
      hidden: ["SKILL", "CERTIFICATION"],
    });
    expect((await a.put(`${ADMIN}/profile`).send({ hidden: ["SKILL", "SKILL"] })).status).toBe(400);
    expect((await a.put(`${ADMIN}/profile`).send({ hidden: ["PASSPORT"] })).status).toBe(400);
  });

  it("keeps the header button empty until set, and refuses a bad target (FR-NAV-10)", async () => {
    const a = await ownerAgent();
    expect((await a.get(`${ADMIN}/navigation`)).body.value).toEqual({ cta: null });
    const saved = await a
      .put(`${ADMIN}/navigation`)
      .send({ cta: { label: " View my work ", target: "/portfolio" } });
    expect(saved.status).toBe(200);
    expect(saved.body.value).toEqual({ cta: { label: "View my work", target: "/portfolio" } });
    expect((await agent(t).get(PUBLIC)).body.settings.navigation.cta.label).toBe("View my work");
    for (const bad of [
      { label: "", target: "/x" },
      { label: "x".repeat(31), target: "/x" },
      { label: "Go", target: "http://insecure.test" },
      { label: "Go", target: "//evil.test" },
      { label: "Go", target: "javascript:alert(1)" },
    ]) {
      expect((await a.put(`${ADMIN}/navigation`).send({ cta: bad })).status, bad.target).toBe(400);
    }
    expect((await a.put(`${ADMIN}/navigation`).send({ cta: null })).status).toBe(200);
  });

  it("changes one setting without touching the others", async () => {
    const a = await ownerAgent();
    await a.put(`${ADMIN}/site`).send({ name: "Kept" });
    await a.put(`${ADMIN}/contact`).send({ ...contact, location: "Kathmandu" });
    const all = (await a.get(ADMIN)).body.settings;
    expect(all.site.name).toBe("Kept");
    expect(all.contact.location).toBe("Kathmandu");
    expect(all.locale).toEqual(SETTING_DEFAULTS.locale);
  });

  it("answers an unknown setting with not found, and shows a default when a stored value no longer fits", async () => {
    const a = await ownerAgent();
    expect((await a.get(`${ADMIN}/nope`)).status).toBe(404);
    expect((await a.put(`${ADMIN}/nope`).send({})).status).toBe(404);

    await t.prisma.siteSetting.create({ data: { key: "theme", value: { broken: true } } });
    expect((await a.get(`${ADMIN}/theme`)).body.value).toEqual(SETTING_DEFAULTS.theme);
  });
});

describe("validation (NFR-SEC-03)", () => {
  it("names the field and the reason, and refuses unknown fields", async () => {
    const a = await ownerAgent();
    const bad = await a.put(`${ADMIN}/contact`).send({
      ...contact,
      email: "nope",
      social: [{ label: "Site", url: "http://plain.example" }],
    });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe("invalid_request");
    expect(bad.body.error.fieldErrors["email"]).toEqual(["invalid"]);
    expect(bad.body.error.fieldErrors["social.0.url"]).toEqual(["https_only"]);

    expect((await a.put(`${ADMIN}/site`).send({ name: "A", extra: 1 })).status).toBe(400);
    expect((await a.put(`${ADMIN}/site`).send({ name: "" })).status).toBe(400);
    expect((await a.put(`${ADMIN}/site`).send([])).status).toBe(400);
    expect((await a.put(`${ADMIN}/theme`).send({ ...theme, accent: "red" })).status).toBe(400);
    expect((await a.put(`${ADMIN}/theme`).send({ ...theme, fontId: "comic" })).status).toBe(400);
    const zone = await a
      .put(`${ADMIN}/locale`)
      .send({ timeZone: "Mars/Olympus", workingDays: [], maintenanceMode: false });
    expect(zone.status).toBe(400);
    expect(await t.prisma.siteSetting.count()).toBe(0);
  });
});

describe("warnings about hard-to-read colours (FR-SET-07)", () => {
  it("saves low-contrast colours but says so", async () => {
    const a = await ownerAgent();
    const res = await a
      .put(`${ADMIN}/theme`)
      .send({ accent: "#00d9ff", background: "#ffffff", text: "#777777", fontId: "inter" });
    expect(res.status).toBe(200);
    expect(res.body.warnings.map((w: { pair: string }) => w.pair)).toEqual([
      "text-on-background",
      "accent-on-background",
    ]);
    expect((await a.get(`${ADMIN}/theme`)).body.value.text).toBe("#777777");
  });

  it("gives no warning when the colours work together or are not set", async () => {
    const a = await ownerAgent();
    const fine = await a
      .put(`${ADMIN}/theme`)
      .send({ accent: "#0a3159", background: "#ffffff", text: "#1b1e21", fontId: "system" });
    expect(fine.body.warnings).toEqual([]);
    expect((await a.put(`${ADMIN}/theme`).send(theme)).body.warnings).toEqual([]);
  });
});

describe("audit and refresh (FR-AUD-01, NFR-PER-07)", () => {
  it("records which setting changed, never what it was changed to", async () => {
    const a = await ownerAgent();
    await a.put(`${ADMIN}/contact`).send({ ...contact, email: "private@example.com" });
    const entry = await t.prisma.auditEntry.findFirst({ where: { action: "settings.updated" } });
    expect(entry).toMatchObject({ objectType: "setting", objectId: "contact", outcome: "success" });
    expect(entry?.actorId).toBeTruthy();
    expect(JSON.stringify(entry)).not.toContain("private@example.com");
  });

  it("asks the web app to refresh after a save, and not after a refused one", async () => {
    const a = await ownerAgent();
    await a.put(`${ADMIN}/site`).send({ name: "" });
    expect(refreshed).toHaveLength(0);
    await a.put(`${ADMIN}/site`).send({ name: "Fine" });
    expect(refreshed).toEqual([["settings"]]);
  });
});

describe("what visitors can read (FR-SET-02, FR-SET-06)", () => {
  it("is open without a session and shows only the public fields", async () => {
    const a = await ownerAgent();
    await a.put(`${ADMIN}/site`).send({ name: "Studio Pukar" });
    await a.put(`${ADMIN}/locale`).send({ ...SETTING_DEFAULTS.locale, maintenanceMode: true });
    await t.prisma.siteSetting.create({
      data: { key: "notifications", value: { to: "secret@example.com" } },
    });

    const res = await agent(t).get(PUBLIC);
    expect(res.status).toBe(200);
    expect(Object.keys(res.body.settings).sort()).toEqual([
      "brand",
      "contact",
      "locale",
      "navigation",
      "profile",
      "site",
      "theme",
    ]);
    expect(res.body.settings.site.name).toBe("Studio Pukar");
    expect(res.body.settings.locale.maintenanceMode).toBe(true);
    expect(JSON.stringify(res.body)).not.toMatch(/secret@example|updatedBy|notifications/);
  });

  it("shows defaults before anything is saved", async () => {
    const res = await agent(t).get(PUBLIC);
    expect(res.body.settings).toEqual({
      ...SETTING_DEFAULTS,
      brand: { brandMark: null, siteIcon: null },
    });
  });
});
