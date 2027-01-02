import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { API_URL, WEB_URL } from "./support/env";
import { enrolAuthenticator, resetOwner, type EnrolledOwner } from "./support/state";
import { signInUi } from "./support/ui";

// Search and sharing fields, and the Redirects screen (FR-SEO-01..04, BR-06).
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

async function createService(page: Page, title: string) {
  await page.goto("/admin/content/service");
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/admin\/content\/service\/[0-9a-f-]{36}$/);
  return page.url().split("/").pop()!;
}

test("the redirects screen is reachable from the side navigation", async ({ page }) => {
  await page.goto("/admin");
  await page
    .getByRole("navigation", { name: "Dashboard", exact: true })
    .getByRole("link", { name: "Redirects" })
    .click();
  await expect(page.getByRole("heading", { level: 1, name: "Redirects" })).toBeVisible();
});

test("the editor previews search and sharing, warns, and saves the Owner's text (FR-SEO-01..03)", async ({
  page,
}) => {
  const id = await createService(page, "Brand design");
  const preview = page.getByTestId("seo-preview");
  await expect(preview).toContainText("Brand design");
  await expect(preview).toContainText("/services/brand-design");
  const warnings = page.getByTestId("seo-warnings");
  await expect(warnings).toContainText("There is no description");
  await expect(warnings).toContainText("There is no sharing picture");

  await page
    .getByLabel("Description", { exact: true })
    .fill("Logos and identities for small firms.");
  await page.getByLabel("Title", { exact: true }).nth(1).fill("Brand design in Kathmandu");
  await expect(preview).toContainText("Brand design in Kathmandu");
  await expect(warnings).not.toContainText("There is no description");
  await page.getByLabel("Ask search engines not to list this page").check();
  await expect(warnings).toContainText("will not be listed by search engines");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: false }).first()).toBeVisible();
  const saved = await get(page, `/admin/content/${id}`);
  expect(saved.body.content.seo).toMatchObject({
    title: "Brand design in Kathmandu",
    description: "Logos and identities for small firms.",
    noindex: true,
  });
});

test("a redirect is added, a circle is refused, and it is removed after confirming (FR-SEO-04)", async ({
  page,
}) => {
  await page.goto("/admin/redirects");
  await page.getByLabel("Old address").fill("/services/old-name");
  await page.getByLabel("New address").fill("/services/new-name");
  await page.getByRole("button", { name: "Add redirect" }).click();
  await expect(page.getByText("Redirect added.")).toBeVisible();
  await expect(page.getByRole("rowheader", { name: "/services/old-name" })).toBeVisible();
  const lookup = await get(page, "/public/redirects?path=/services/old-name");
  expect(lookup.body).toEqual({ toPath: "/services/new-name", status: 301 });

  await page.getByLabel("Old address").fill("/services/new-name");
  await page.getByLabel("New address").fill("/services/old-name");
  await page.getByRole("button", { name: "Add redirect" }).click();
  await expect(page.getByText("That would send visitors in a circle.")).toBeVisible();

  await page.getByLabel("Old address").fill("/contact");
  await page.getByLabel("New address").fill("/elsewhere");
  await page.getByRole("button", { name: "Add redirect" }).click();
  await expect(page.getByText("The site needs that address, so it cannot redirect.")).toBeVisible();

  await page.getByRole("button", { name: /^Remove \/services\/old-name/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove redirect" }).click();
  await expect(page.getByText("Redirect removed.")).toBeVisible();
  await expect(page.getByRole("rowheader", { name: "/services/old-name" })).toHaveCount(0);
});

test("changing a published address adds the redirect, visible on the screen (BR-06)", async ({
  page,
}) => {
  await page.request.post(`${API_URL}/api/v1/admin/content`, {
    headers: { Origin: WEB_URL },
    data: {
      type: "PAGE",
      title: "Our approach",
      content: {
        body: {
          type: "doc",
          content: [{ type: "paragraph", content: [{ type: "text", text: "Hello" }] }],
        },
      },
    },
  });
  const list = await get(page, "/admin/content?type=PAGE&sort=title&limit=10");
  const item = list.body.items.find((i: { title: string }) => i.title === "Our approach");
  const published = await page.request.post(`${API_URL}/api/v1/admin/content/${item.id}/publish`, {
    headers: { Origin: WEB_URL },
    data: { revision: item.revision },
  });
  expect(published.status()).toBe(200);
  const live = await published.json();
  const renamed = await page.request.patch(`${API_URL}/api/v1/admin/content/${item.id}`, {
    headers: { Origin: WEB_URL },
    data: { slug: "how-we-work", revision: live.revision },
  });
  expect(renamed.status()).toBe(200);
  const again = await renamed.json();
  await page.request.post(`${API_URL}/api/v1/admin/content/${item.id}/publish`, {
    headers: { Origin: WEB_URL },
    data: { revision: again.revision },
  });
  await page.goto("/admin/redirects");
  await expect(page.getByRole("rowheader", { name: "/our-approach" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "/how-we-work" })).toBeVisible();
});

for (const [name, width] of [
  ["mobile", 320],
  ["desktop", 1280],
] as const) {
  test(`the redirects screen and the search fields pass the accessibility check at ${name} width`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/admin/redirects");
    await expect(page.getByRole("heading", { level: 1, name: "Redirects" })).toBeVisible();
    await expectAccessible(page);
    await createService(page, "Accessibility check");
    await expect(page.getByTestId("seo-preview")).toBeVisible();
    await expectAccessible(page);
  });
}
