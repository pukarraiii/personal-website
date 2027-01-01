import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { API_URL, WEB_URL } from "./support/env";
import { enrolAuthenticator, resetOwner, type EnrolledOwner } from "./support/state";
import { signInUi } from "./support/ui";

// The media library (FR-MED-01..10), end to end against the real API and local file store.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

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

async function uploadPng(page: Page, name = "team.png") {
  await page
    .getByLabel("Choose files to upload", { exact: true })
    .setInputFiles({ name, mimeType: "image/png", buffer: PNG });
  await expect(page.getByText(`Uploaded ${name}.`)).toBeVisible();
}

/** Opens the item's own page and waits until it is there. */
async function openItem(page: Page, name: RegExp) {
  await page.getByRole("link", { name }).click();
  await expect(page).toHaveURL(/\/admin\/media\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: "Details" })).toBeVisible();
}

test("is reachable from the side navigation", async ({ page }) => {
  await page
    .getByRole("navigation", { name: "Dashboard", exact: true })
    .getByRole("link", { name: "Media library" })
    .click();
  await expect(page).toHaveURL(/\/admin\/media$/);
  await expect(page.getByRole("heading", { level: 1, name: "Media library" })).toBeVisible();
  await expect(page.getByText("Nothing here yet.")).toBeVisible();
  await expect(page.getByRole("meter", { name: "File storage used" })).toBeVisible();
});

test("uploads a picture, shows it in the list, and updates the storage meter", async ({ page }) => {
  await page.goto("/admin/media");
  await uploadPng(page);
  const card = page.getByRole("link", { name: /team\.png/ });
  await expect(card).toBeVisible();
  await expect(card.getByText("Needs alternative text")).toBeVisible();
  await expect(page.getByText(/of 1\.0 GB used/)).toBeVisible();
  await expect(page.getByText(/^0 B of/)).toHaveCount(0);
});

test("refuses a file by what it is, whatever its name says, with a plain reason", async ({
  page,
}) => {
  await page.goto("/admin/media");
  await page.getByLabel("Choose files to upload", { exact: true }).setInputFiles({
    name: "holiday.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from("not a picture"),
  });
  await expect(
    page.getByText(/holiday\.jpg was not uploaded: That file type is not accepted/),
  ).toBeVisible();
  await expect(page.getByText("Nothing here yet.")).toBeVisible();
});

test("edits the alternative text, and the item then counts as ready", async ({ page }) => {
  await page.goto("/admin/media");
  await uploadPng(page);
  await openItem(page, /team\.png/);
  await expect(page).toHaveURL(/\/admin\/media\/[0-9a-f-]{36}$/);
  await page.getByLabel("Alternative text", { exact: true }).fill("A single red dot");
  await page.getByLabel("Title").fill("Team photo");
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  await page.goto("/admin/media");
  const card = page.getByRole("link", { name: /Team photo/ });
  await expect(card).toBeVisible();
  await expect(card.getByText("Needs alternative text")).toHaveCount(0);
});

test("asks before deleting, naming the item, then removes it", async ({ page }) => {
  await page.goto("/admin/media");
  await uploadPng(page);
  await openItem(page, /team\.png/);
  await page.getByRole("button", { name: "Delete…" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete team.png?" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await expectAccessible(page);
  await dialog.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/media$/);
  await expect(page.getByText("Nothing here yet.")).toBeVisible();
});

test("will not delete an item that content uses, and lists where", async ({ page }) => {
  await page.goto("/admin/media");
  await uploadPng(page);
  await openItem(page, /team\.png/);
  const id = page.url().split("/").pop()!;
  const created = await page.request.post(`${API_URL}/api/v1/admin/content`, {
    headers: { Origin: WEB_URL },
    data: { type: "SERVICE", title: "Brand Design", content: { image: { mediaId: id } } },
  });
  expect(created.status()).toBe(201);
  await page.reload();
  await expect(page.getByText(/Brand Design \(draft\)/)).toBeVisible();

  await page.getByRole("button", { name: "Delete…" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText("This item is still used.")).toBeVisible();
  await expect(page.getByText(/Brand Design \(draft\)/)).toHaveCount(2);
  await expect(page).toHaveURL(new RegExp(`/admin/media/${id}$`));
});

test("replaces the file and keeps the same item", async ({ page }) => {
  await page.goto("/admin/media");
  await uploadPng(page);
  await openItem(page, /team\.png/);
  const url = page.url();
  await page
    .getByLabel("Choose the new file", { exact: true })
    .setInputFiles({ name: "new.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByText("The file was replaced.")).toBeVisible();
  expect(page.url()).toBe(url);
  await expect(page.getByText("new.png").first()).toBeVisible();
});

test("chooses the brand mark with the picker, and visitors get it", async ({ page, request }) => {
  await page.goto("/admin/media");
  await uploadPng(page);
  await openItem(page, /team\.png/);
  await page.getByLabel("Alternative text", { exact: true }).fill("Our mark");
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();

  await page.goto("/admin/settings");
  await page
    .getByRole("group", { name: "Brand mark" })
    .getByRole("button", { name: "Choose picture…" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Choose from the library" });
  await expectAccessible(page);
  await dialog.getByRole("button", { name: /Choose team\.png/ }).click();
  await expect(dialog).toBeHidden();
  await page
    .getByRole("region", { name: "Website name" })
    .getByRole("button", { name: "Save" })
    .click();
  await expect(page.getByText("Saved.")).toBeVisible();

  const settings = (await (await request.get(`${API_URL}/api/v1/public/settings`)).json()).settings;
  expect(settings.brand.brandMark).toMatchObject({ alt: "Our mark" });
});

for (const [name, width] of [
  ["320 px", 320],
  ["1280 px", 1280],
] as const) {
  test(`the detail page and the upload results are accessible at ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/admin/media");
    await uploadPng(page);
    await page
      .getByLabel("Choose files to upload", { exact: true })
      .setInputFiles({ name: "bad.jpg", mimeType: "image/jpeg", buffer: Buffer.from("nope") });
    await expect(page.getByText(/bad\.jpg was not uploaded/)).toBeVisible();
    await expectAccessible(page);
    await openItem(page, /team\.png/);
    await expect(page.getByRole("heading", { name: "Details" })).toBeVisible();
    await expectAccessible(page);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
}
