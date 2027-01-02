import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { API_URL, WEB_URL } from "./support/env";
import { enrolAuthenticator, resetOwner, type EnrolledOwner } from "./support/state";
import { signInUi } from "./support/ui";

// The project editor and the Categories and tags screen (FR-PRM-*, FR-PRJ-*).
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

let owner: EnrolledOwner;
test.beforeEach(async ({ page }) => {
  await resetOwner();
  owner = await enrolAuthenticator();
  await signInUi(page, owner.secret);
});

async function expectAccessible(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(
    results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`),
  ).toEqual([]);
}

const get = async (page: Page, path: string) => {
  const res = await page.request.get(`${API_URL}/api/v1${path}`, { headers: { Origin: WEB_URL } });
  return { status: res.status(), body: await res.json() };
};
const post = async (page: Page, path: string, data: unknown) => {
  const res = await page.request.post(`${API_URL}/api/v1${path}`, {
    headers: { Origin: WEB_URL },
    data,
  });
  return { status: res.status(), body: res.status() === 204 ? null : await res.json() };
};

async function uploadPicture(page: Page, altText = "A red dot") {
  const res = await page.request.post(`${API_URL}/api/v1/admin/media`, {
    headers: { Origin: WEB_URL },
    multipart: { file: { name: "cover.png", mimeType: "image/png", buffer: PNG }, altText },
  });
  expect(res.status()).toBe(201);
  return (await res.json()).id as string;
}

async function createProject(page: Page, title: string) {
  await page.goto("/admin/content/project");
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/admin\/content\/project\/[0-9a-f-]{36}$/);
  return page.url().split("/").pop()!;
}

test("is reachable from the side navigation", async ({ page }) => {
  await page.goto("/admin");
  const nav = page.getByRole("navigation", { name: "Dashboard", exact: true });
  await nav.getByRole("link", { name: "Projects" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Projects" })).toBeVisible();
  await nav.getByRole("link", { name: "Categories and tags" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Categories and tags" })).toBeVisible();
});

test("a project lists what it is missing, then publishes once complete (AC-PRM-1)", async ({
  page,
}) => {
  await uploadPicture(page);
  const id = await createProject(page, "Studio logo");
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  for (const text of [
    "Summary is required.",
    "Your role is required.",
    "Category is required.",
    "Cover image is required.",
  ]) {
    await expect(page.getByText(text)).toBeVisible();
  }

  await page.getByLabel("Summary", { exact: true }).fill("A new identity for a local studio.");
  await page.getByLabel("Your role", { exact: true }).fill("Lead designer");
  await page.getByLabel("New category").fill("Branding");
  await page.getByRole("button", { name: /Add and choose Categories/ }).click();
  await expect(page.getByLabel("Branding")).toBeChecked();
  await page.getByRole("button", { name: "Choose cover…" }).click();
  await page
    .getByRole("dialog", { name: "Choose from the library" })
    .getByRole("button", { name: /Choose cover\.png/ })
    .click();
  await expect(page.getByLabel("Across (0 left, 100 right)")).toBeVisible();
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByText("Published.", { exact: true })).toBeVisible();
  const live = await get(page, "/public/content/project/studio-logo");
  expect(live.status).toBe(200);
  expect(live.body.content.cover).toMatchObject({ focalX: 0.5, focalY: 0.5 });
  expect((await get(page, `/admin/content/${id}`)).body.state).toBe("PUBLISHED");
});

test("the focal point is saved with the cover", async ({ page }) => {
  await uploadPicture(page);
  const id = await createProject(page, "Poster");
  await page.getByRole("button", { name: "Choose cover…" }).click();
  await page
    .getByRole("dialog", { name: "Choose from the library" })
    .getByRole("button", { name: /Choose cover\.png/ })
    .click();
  await page.getByLabel("Across (0 left, 100 right)").fill("20");
  await page.getByLabel("Down (0 top, 100 bottom)").fill("80");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(/Saved \d/)).toBeVisible();
  const cover = (await get(page, `/admin/content/${id}`)).body.content.cover;
  expect(cover.focalX).toBeCloseTo(0.2, 2);
  expect(cover.focalY).toBeCloseTo(0.8, 2);
});

test("the client's name is left off the public page unless permission is recorded (AC-PRJ-2)", async ({
  page,
}) => {
  await uploadPicture(page);
  await createProject(page, "Cafe menu");
  await page.getByLabel("Summary", { exact: true }).fill("A menu for a cafe.");
  await page.getByLabel("Your role", { exact: true }).fill("Designer");
  await page.getByLabel("New category").fill("Print");
  await page.getByRole("button", { name: /Add and choose Categories/ }).click();
  await page.getByRole("button", { name: "Choose cover…" }).click();
  await page
    .getByRole("dialog", { name: "Choose from the library" })
    .getByRole("button", { name: /Choose cover\.png/ })
    .click();
  await page.getByLabel("Client name").fill("Acme Coffee");
  await expect(page.getByLabel("The client agreed to be named")).not.toBeChecked();
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByText("Published.", { exact: true })).toBeVisible();
  expect(JSON.stringify((await get(page, "/public/content/project/cafe-menu")).body)).not.toContain(
    "Acme",
  );

  await page.getByLabel("The client agreed to be named").check();
  await page.getByRole("button", { name: "Publish changes" }).click();
  await expect(page.getByText("Published.", { exact: true })).toBeVisible();
  expect((await get(page, "/public/content/project/cafe-menu")).body.content.clientName).toBe(
    "Acme Coffee",
  );
});

test("merges a category into another, and projects follow", async ({ page }) => {
  const logos = (await post(page, "/admin/taxonomy/categories", { name: "Logos" })).body
    .id as string;
  const branding = (await post(page, "/admin/taxonomy/categories", { name: "Branding" })).body
    .id as string;
  const project = (
    await post(page, "/admin/content", {
      type: "PROJECT",
      title: "Mark",
      content: { categoryIds: [logos] },
    })
  ).body;

  await page.goto("/admin/taxonomy");
  await page.getByRole("button", { name: /Merge… Logos/ }).click();
  const dialog = page.getByRole("dialog", { name: "Merge Logos" });
  await expectAccessible(page);
  await dialog.getByLabel("Merge into").selectOption({ label: "Branding" });
  await dialog.getByRole("button", { name: "Merge", exact: true }).click();
  await expect(page.getByRole("row", { name: /Logos/ })).toHaveCount(0);
  await expect(page.getByRole("row", { name: /Branding\s+1/ })).toBeVisible();
  expect((await get(page, `/admin/content/${project.id}`)).body.content.categoryIds).toEqual([
    branding,
  ]);
});

test("deleting a category that projects use needs a replacement or a clear yes (FR-PRM-08)", async ({
  page,
}) => {
  const old = (await post(page, "/admin/taxonomy/categories", { name: "Old" })).body.id as string;
  const fresh = (await post(page, "/admin/taxonomy/categories", { name: "Fresh" })).body
    .id as string;
  const project = (
    await post(page, "/admin/content", {
      type: "PROJECT",
      title: "Mark",
      content: { categoryIds: [old] },
    })
  ).body;

  await page.goto("/admin/taxonomy");
  await page.getByRole("button", { name: /Delete… Old/ }).click();
  const dialog = page.getByRole("dialog", { name: "Delete Old?" });
  await expect(dialog.getByText("Mark")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Delete", exact: true })).toBeDisabled();
  await expectAccessible(page);
  await dialog.getByLabel("Replace it with").selectOption({ label: "Fresh" });
  await dialog.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByRole("row", { name: /Old/ })).toHaveCount(0);
  expect((await get(page, `/admin/content/${project.id}`)).body.content.categoryIds).toEqual([
    fresh,
  ]);
});

test("renames a tag, and refuses a name that is already used", async ({ page }) => {
  await post(page, "/admin/taxonomy/tags", { name: "Logo" });
  await post(page, "/admin/taxonomy/tags", { name: "Print" });
  await page.goto("/admin/taxonomy");
  await page.getByRole("button", { name: /Rename… Logo/ }).click();
  const dialog = page.getByRole("dialog", { name: "Rename Logo" });
  await dialog.getByLabel("New name").fill("print");
  await dialog.getByRole("button", { name: "Rename", exact: true }).click();
  await expect(dialog.getByText("That name is already used.")).toBeVisible();
  await dialog.getByLabel("New name").fill("Identity");
  await dialog.getByRole("button", { name: "Rename", exact: true }).click();
  await expect(page.getByRole("row", { name: /Identity/ })).toBeVisible();
});

for (const [name, width] of [
  ["320 px", 320],
  ["1280 px", 1280],
] as const) {
  test(`the project editor and the categories screen are accessible at ${name}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await uploadPicture(page);
    await createProject(page, "Accessible project");
    await page.getByRole("button", { name: "Choose cover…" }).click();
    await page
      .getByRole("dialog", { name: "Choose from the library" })
      .getByRole("button", { name: /Choose cover\.png/ })
      .click();
    await page.getByRole("button", { name: "Add Picture" }).click();
    await expectAccessible(page);
    await page.goto("/admin/taxonomy");
    await expectAccessible(page);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
}
