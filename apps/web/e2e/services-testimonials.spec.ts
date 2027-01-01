import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { API_URL, WEB_URL } from "./support/env";
import { enrolAuthenticator, resetOwner, type EnrolledOwner } from "./support/state";
import { signInUi } from "./support/ui";

// Service and testimonial editors (FR-SVM-*, FR-SVC-*, FR-TSM-*, FR-TST-*).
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

const api = async (page: Page, path: string) => {
  const res = await page.request.get(`${API_URL}/api/v1${path}`, { headers: { Origin: WEB_URL } });
  return { status: res.status(), body: res.status() === 204 ? null : await res.json() };
};

async function create(page: Page, type: "service" | "testimonial", title: string) {
  await page.goto(`/admin/content/${type}`);
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/content/${type}/[0-9a-f-]{36}$`));
  return page.url().split("/").pop()!;
}

const save = async (page: Page) => {
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(/Saved \d/)).toBeVisible();
};

test("is reachable from the side navigation", async ({ page }) => {
  await page.goto("/admin");
  const nav = page.getByRole("navigation", { name: "Dashboard", exact: true });
  await nav.getByRole("link", { name: "Services" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Services" })).toBeVisible();
  await nav.getByRole("link", { name: "Testimonials" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Testimonials" })).toBeVisible();
});

test("a service needs its descriptions; without a price visitors are told to ask (AC-SVC-1)", async ({
  page,
}) => {
  await create(page, "service", "Brand design");
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByText("Short description is required.")).toBeVisible();
  await expect(page.getByText("Full description is required.")).toBeVisible();

  await page
    .getByLabel("Short description", { exact: true })
    .fill("Logos and identity for small businesses.");
  await page.getByRole("textbox", { name: "Full description" }).click();
  await page.keyboard.type("We design a clear identity that you can use everywhere.");
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByText("Published.", { exact: true })).toBeVisible();

  const live = await api(page, "/public/content/service/brand-design");
  expect(live.status).toBe(200);
  expect(live.body.content.price ?? null).toBeNull(); // the public page shows "Contact for quote"
  expect(live.body.content.shortDescription).toBe("Logos and identity for small businesses.");
});

test("saves a price, outcomes, steps, questions and audience, and keeps them after a reload", async ({
  page,
}) => {
  await create(page, "service", "Website build");
  await page.getByLabel("Short description", { exact: true }).fill("A fast, accessible website.");
  await page.getByLabel("Starting from").fill("45000");
  await expect(page.getByLabel("Second price (optional)")).toBeVisible();
  await page.getByRole("button", { name: "Add Outcome" }).click();
  await page.getByLabel("Outcome 1").fill("More enquiries");
  await page.getByRole("button", { name: "Add Step" }).click();
  await page.getByLabel("Step title 1").fill("Discovery");
  await page.getByRole("button", { name: "Add Question" }).click();
  await page.getByLabel("Question 1").fill("How long does it take?");
  await page.getByLabel("Answer 1").fill("About four weeks.");
  await page.getByLabel("Small and medium businesses").check();
  await save(page);
  await page.reload();
  await expect(page.getByLabel("Starting from")).toHaveValue("45000");
  await expect(page.getByLabel("Currency code", { exact: true })).toHaveValue("NPR");
  await expect(page.getByLabel("Outcome 1")).toHaveValue("More enquiries");
  await expect(page.getByLabel("Question 1")).toHaveValue("How long does it take?");
  await expect(page.getByLabel("Small and medium businesses")).toBeChecked();
});

test("links a related project and shows it as chosen", async ({ page }) => {
  const project = await page.request.post(`${API_URL}/api/v1/admin/content`, {
    headers: { Origin: WEB_URL },
    data: { type: "PROJECT", title: "Studio logo", content: {} },
  });
  expect(project.status()).toBe(201);
  const id = await create(page, "service", "Brand design");
  await page.getByLabel(/Studio logo/).check();
  await save(page);
  const item = await api(page, `/admin/content/${id}`);
  expect(item.body.content.relatedProjectIds).toEqual([(await project.json()).id]);
});

test("a testimonial is published only with permission and its date, and the private note stays private", async ({
  page,
}) => {
  await create(page, "testimonial", "Kind words");
  await page.getByLabel("Quotation").fill("They were a pleasure to work with.");
  await page.getByLabel("Attribution", { exact: true }).fill("A long-standing client");
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByText(/Permission must be recorded/)).toBeVisible();

  await page.getByLabel("The person gave permission to publish this").check();
  await page.getByLabel("Date permission was given").fill("2026-12-01");
  await page.getByLabel("Private note: how it was given").fill("By e-mail on 1 December");
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByText("Published.", { exact: true })).toBeVisible();

  const list = await api(page, "/public/content/testimonial");
  expect(list.body.items).toHaveLength(1);
  const text = JSON.stringify(list.body);
  expect(text).toContain("They were a pleasure to work with.");
  expect(text).not.toMatch(/By e-mail|permissionNote/);
});

test("recording withdrawal removes the testimonial from the public site at once (AC-TSM-1)", async ({
  page,
}) => {
  await create(page, "testimonial", "Kind words");
  await page.getByLabel("Quotation").fill("Great work.");
  await page.getByLabel("Attribution", { exact: true }).fill("A. Client");
  await page.getByLabel("The person gave permission to publish this").check();
  await page.getByLabel("Date permission was given").fill("2026-12-01");
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByText("Published.", { exact: true })).toBeVisible();
  expect((await api(page, "/public/content/testimonial")).body.items).toHaveLength(1);

  await page.getByRole("button", { name: "Record that permission was withdrawn…" }).click();
  const dialog = page.getByRole("dialog", { name: "Record withdrawal of permission?" });
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await expectAccessible(page);
  await dialog.getByRole("button", { name: "Record withdrawal" }).click();
  await expect(page.getByText("Saved. It is no longer published.")).toBeVisible();
  await expect(page.getByText("State: Unpublished")).toBeVisible();
  expect((await api(page, "/public/content/testimonial")).body.items).toHaveLength(0);
  await expect(page.getByLabel("The person gave permission to publish this")).not.toBeChecked();
});

for (const [name, width] of [
  ["320 px", 320],
  ["1280 px", 1280],
] as const) {
  test(`the service and testimonial editors are accessible at ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await create(page, "service", "Accessible service");
    await page.getByRole("button", { name: "Add Outcome" }).click();
    await page.getByLabel("Starting from").fill("1000");
    await expectAccessible(page);
    await create(page, "testimonial", "Accessible words");
    await page.getByLabel("The person gave permission to publish this").check();
    await expectAccessible(page);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
}
