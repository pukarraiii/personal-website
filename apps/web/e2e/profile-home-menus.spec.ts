import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { API_URL, WEB_URL } from "./support/env";
import { enrolAuthenticator, resetOwner, type EnrolledOwner } from "./support/state";
import { signInUi } from "./support/ui";

// The Profile screen, the Home page editor, page menu places and the Menus screen
// (FR-PFM-*, FR-ABT-*, FR-HOM-*, FR-PGM-*).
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

async function createPage(page: Page, title: string) {
  await page.goto("/admin/content/page");
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/admin\/content\/page\/[0-9a-f-]{36}$/);
  return page.url().split("/").pop()!;
}

test("the new screens are reachable from the side navigation", async ({ page }) => {
  await page.goto("/admin");
  const nav = page.getByRole("navigation", { name: "Dashboard", exact: true });
  await nav.getByRole("link", { name: "Profile" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Profile" })).toBeVisible();
  await nav.getByRole("link", { name: "Menus" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Menus" })).toBeVisible();
  await nav.getByRole("link", { name: "Home page" }).click();
  await expect(page).toHaveURL(/\/admin\/content\/page\/[0-9a-f-]{36}$/);
});

test("a skill and an experience entry are added, and an end before the start is refused (AC-PFM-1)", async ({
  page,
}) => {
  await page.goto("/admin/profile");
  await page.getByLabel("Skill name").fill("Facilitation");
  await page.getByRole("button", { name: "Add skill" }).click();
  await expect(page).toHaveURL(/\/admin\/content\/profile-entry\/[0-9a-f-]{36}$/);
  await page.getByLabel("Category", { exact: true }).fill("Workshops");
  await page.getByLabel("Level").selectOption("ADVANCED");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: false }).first()).toBeVisible();

  await page.goto("/admin/profile");
  await page.getByLabel("Role", { exact: true }).fill("Trainer");
  await page.getByRole("button", { name: "Add experience" }).click();
  await expect(page).toHaveURL(/\/admin\/content\/profile-entry\/[0-9a-f-]{36}$/);
  await page.getByLabel("Organisation").fill("A training company");
  await page.getByLabel("Start (month)").fill("2024-06");
  await page.getByLabel("End (month)").fill("2023-01");
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByText("End cannot be before the start.")).toBeVisible();
  await page.getByLabel("End (month)").fill("2025-01");
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByText("Published.", { exact: true })).toBeVisible();
});

test("hiding a profile section is saved and visitors are told (FR-PFM-03)", async ({ page }) => {
  await page.goto("/admin/profile");
  await page.getByLabel("Show this section on the About page: Skills").uncheck();
  await expect(page.getByText("Hidden. Visitors see nothing for it.")).toBeVisible();
  await expect
    .poll(async () => (await get(page, "/public/settings")).body.settings.profile.hidden)
    .toEqual(["SKILL"]);
  await page.reload();
  await expect(page.getByLabel("Show this section on the About page: Skills")).not.toBeChecked();
});

test("the Home page lists the chosen sections that will not appear (FR-PGM-02)", async ({
  page,
}) => {
  await page.goto("/admin/home");
  await expect(page).toHaveURL(/\/admin\/content\/page\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("button", { name: "Unpublish" })).toHaveCount(0);
  await page.getByLabel("Headline", { exact: true }).first().fill("Clear workshops");
  await page.getByLabel("Show: Working process").uncheck();
  const list = page.getByTestId("not-appearing");
  await expect(list).toContainText("Working process: You have hidden it.");
  await expect(list).toContainText("Featured services: It has nothing to show yet.");
  await page.getByRole("button", { name: "Move down Highlights" }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: false }).first()).toBeVisible();
  const home = await get(page, "/admin/content/home");
  expect(home.body.content.hero.headline).toBe("Clear workshops");
  expect(home.body.content.sections[0].section).toBe("SERVICES");
  expect(
    home.body.content.sections.find((s: { section: string }) => s.section === "PROCESS"),
  ).toMatchObject({ visible: false });
});

test("a service is featured in the chosen order and only three fit (FR-HOM-05)", async ({
  page,
}) => {
  for (const title of ["Alpha", "Beta", "Gamma", "Delta"]) {
    const res = await post(page, "/admin/content", { type: "SERVICE", title, content: {} });
    expect(res.status).toBe(201);
  }
  await page.goto("/admin/home");
  const add = async (name: string) => {
    await page
      .getByLabel(/^Choose one to add \(Featured services\)/)
      .selectOption({ label: `${name} (Draft)` });
    await page.getByRole("button", { name: /^Add Featured services/ }).click();
  };
  await add("Gamma");
  await add("Alpha");
  await add("Beta");
  await expect(page.getByLabel(/^Choose one to add \(Featured services\)/)).toHaveCount(0);
  await page.getByRole("button", { name: "Move up Beta" }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: false }).first()).toBeVisible();
  const home = await get(page, "/admin/content/home");
  const services = await get(page, "/admin/content?type=SERVICE&sort=title&limit=10");
  const titleOf = (id: string) =>
    services.body.items.find((i: { id: string }) => i.id === id).title;
  expect(home.body.content.featuredServiceIds.map(titleOf)).toEqual(["Gamma", "Beta", "Alpha"]);
});

test("a page is placed in a menu, renamed and hidden while unpublished (FR-PGM-05..07)", async ({
  page,
}) => {
  const id = await createPage(page, "Frequently asked questions");
  await expect(page.getByLabel("Main menu")).toBeEnabled();
  await page.getByLabel("Main menu").click();
  await expect(page.getByLabel("Main menu")).toBeChecked();
  await expect(
    page.getByText("This page is not published, so visitors will not see the link yet."),
  ).toBeVisible();
  expect((await get(page, "/public/menus")).body.primary ?? []).toHaveLength(0);

  await page.goto("/admin/menus");
  await expect(
    page.getByText("Its page is not published, so visitors do not see this entry."),
  ).toBeVisible();
  const label = page.getByLabel(/^Label: Frequently asked questions/);
  await label.fill("FAQ");
  await page.getByRole("button", { name: /^Save name/ }).click();
  await expect(page.getByLabel(/^Label: FAQ/)).toBeVisible();

  // Publish the page (body is required): the entry becomes visible to visitors.
  await page.goto(`/admin/content/page/${id}`);
  const body = page.getByRole("textbox", { name: "Text" });
  await body.click();
  await page.keyboard.type("Answers to common questions.");
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByText("Published.", { exact: true })).toBeVisible();
  const menus = await get(page, "/public/menus");
  expect(JSON.stringify(menus.body)).toContain("FAQ");

  await page.getByRole("button", { name: "Unpublish" }).click();
  await expect(page.getByText("Unpublished.", { exact: true })).toBeVisible();
  await expect
    .poll(async () => JSON.stringify((await get(page, "/public/menus")).body))
    .not.toContain("FAQ");
});

test("an entry with an outside address is added, marked external and removed after confirming", async ({
  page,
}) => {
  await page.goto("/admin/menus");
  await page.getByLabel("Links to").selectOption("address");
  await page.getByLabel("Label", { exact: true }).last().fill("Talks");
  await page.getByLabel("Address", { exact: true }).fill("https://example.com/talks");
  await page.getByRole("button", { name: "Add entry" }).click();
  await expect(page.getByText("Entry added.")).toBeVisible();
  await expect(page.getByText(/opens in a new window/)).toBeVisible();
  await page.getByRole("button", { name: /^Remove Talks/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove entry" }).click();
  await expect(page.getByText("Entry removed.")).toBeVisible();
  await expect(page.getByLabel(/^Label: Talks/)).toHaveCount(0);
});

for (const [name, width] of [
  ["mobile", 320],
  ["desktop", 1280],
] as const) {
  test(`the profile, menus and Home editor pass the accessibility check at ${name} width`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/admin/profile");
    await expect(page.getByRole("heading", { level: 1, name: "Profile" })).toBeVisible();
    await expectAccessible(page);
    await page.goto("/admin/menus");
    await expect(page.getByRole("heading", { level: 1, name: "Menus" })).toBeVisible();
    await expectAccessible(page);
    await page.goto("/admin/home");
    await expect(page.getByLabel("Headline", { exact: true }).first()).toBeVisible();
    await expectAccessible(page);
  });
}
