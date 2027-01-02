import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { API_URL, WEB_URL } from "./support/env";
import { clearPublicCache, enrolAuthenticator, resetOwner } from "./support/state";
import { signInUi } from "./support/ui";

// The public frame: menu, footer, skip link, 404, sitemap, robots and maintenance mode
// (NAV-01..10, PGS-07, PGS-08, SEO-02). The real refresh is wired, so each change the Owner makes
// must show on the public page at once, not after the one-hour fallback.
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const headers = { Origin: WEB_URL };

test.beforeEach(async ({ page }) => {
  await resetOwner();
  await clearPublicCache();
  const owner = await enrolAuthenticator();
  await signInUi(page, owner.secret);
});

async function api(
  page: Page,
  method: "post" | "put" | "delete" | "patch",
  path: string,
  data?: unknown,
) {
  const res = await page.request[method](`${API_URL}/api/v1${path}`, {
    headers,
    ...(data === undefined ? {} : { data }),
  });
  const text = await res.text();
  return { status: res.status(), body: text ? JSON.parse(text) : null };
}

async function publishedPage(page: Page, title: string, seo?: { noindex: boolean }) {
  const body = {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "Hello" }] }],
  };
  const created = await api(page, "post", "/admin/content", {
    type: "PAGE",
    title,
    content: { body, ...(seo ? { seo } : {}) },
  });
  expect(created.status).toBe(201);
  const published = await api(page, "post", `/admin/content/${created.body.id}/publish`, {
    revision: created.body.revision,
  });
  expect(published.status).toBe(200);
  return {
    id: created.body.id as string,
    slug: published.body.slug as string,
    revision: published.body.revision as number,
  };
}

async function expectAccessible(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(
    results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`),
  ).toEqual([]);
}

test("the skip link is the first stop and lands on the main content (NAV-08)", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to main content" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#main$/);
  await expect(page.getByRole("main")).toBeVisible();
});

test("a published page joins the menu, is marked on its own page and leaves when unpublished (NAV-01..03)", async ({
  page,
}) => {
  const home = await api(page, "post", "/admin/menus", {
    menu: "PRIMARY",
    label: "Start",
    url: "/",
  });
  expect(home.status).toBe(201);
  // Visit first so the menu is cached: the refresh, not a cold start, must bring the new entry.
  await page.goto("/");
  const { id, revision } = await publishedPage(page, "How I work");
  const entry = await api(page, "post", "/admin/menus", {
    menu: "PRIMARY",
    label: "How I work",
    contentId: id,
  });
  expect(entry.status).toBe(201);

  await expect
    .poll(async () => {
      await page.goto("/");
      return page.getByRole("navigation", { name: "Primary" }).getByText("How I work").count();
    })
    .toBe(1);
  const nav = page.getByRole("navigation", { name: "Primary" });
  await expect(nav.getByRole("link", { name: "How I work" })).toHaveAttribute(
    "href",
    "/how-i-work",
  );
  await expect(nav.getByRole("link", { name: "Start" })).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link", { name: "How I work" })).not.toHaveAttribute("aria-current");

  expect((await api(page, "post", `/admin/content/${id}/unpublish`, { revision })).status).toBe(
    200,
  );
  await expect
    .poll(async () => {
      await page.goto("/");
      return page.getByRole("navigation", { name: "Primary" }).getByText("How I work").count();
    })
    .toBe(0);
});

test("on a phone the menu collapses behind a button that says whether it is open (NAV-04)", async ({
  page,
}) => {
  await api(page, "post", "/admin/menus", { menu: "PRIMARY", label: "Start", url: "/" });
  await page.setViewportSize({ width: 375, height: 800 });
  // The refresh is sent in the background, so the first load may still be the old menu.
  await expect
    .poll(async () => {
      await page.goto("/");
      return page.getByRole("button", { name: "Menu" }).count();
    })
    .toBe(1);
  const toggle = page.getByRole("button", { name: "Menu" });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("link", { name: "Start" })).toBeHidden();
  await toggle.click();
  await expect(page.getByRole("button", { name: "Close menu" })).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  await expect(page.getByRole("link", { name: "Start" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Menu" })).toHaveAttribute(
    "aria-expanded",
    "false",
  );
});

test("the header button and footer show only what the Owner entered (NAV-07, NAV-10)", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("banner").getByRole("link", { name: "Work with me" })).toHaveCount(0);
  await expect(page.getByRole("contentinfo").getByRole("heading")).toHaveCount(0);

  expect(
    (
      await api(page, "put", "/admin/settings/navigation", {
        cta: { label: "Work with me", target: "https://example.com/hire" },
      })
    ).status,
  ).toBe(200);
  expect(
    (
      await api(page, "put", "/admin/settings/contact", {
        email: "hello@example.com",
        phone: "",
        location: "Kathmandu",
        social: [{ label: "LinkedIn", url: "https://www.linkedin.com/in/example" }],
      })
    ).status,
  ).toBe(200);

  await expect
    .poll(async () => {
      await page.goto("/");
      return page.getByRole("banner").getByRole("link", { name: "Work with me" }).count();
    })
    .toBe(1);
  const footer = page.getByRole("contentinfo");
  await expect(footer.getByRole("link", { name: "hello@example.com" })).toHaveAttribute(
    "href",
    "mailto:hello@example.com",
  );
  await expect(footer.getByText("Kathmandu")).toBeVisible();
  const social = footer.getByRole("link", { name: /LinkedIn/ });
  await expect(social).toHaveAttribute("rel", "noopener noreferrer");
  await expect(social).toHaveAttribute("target", "_blank");
});

test("an address with nothing on it is a real 404 with a way on (PGS)", async ({ page }) => {
  await api(page, "post", "/admin/menus", { menu: "PRIMARY", label: "Start", url: "/" });
  const response = await page.goto("/no-such-page-here");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("404");
  await expect(page.getByRole("link", { name: "Go to the home page" })).toBeVisible();
  await expect(page.getByRole("banner")).toBeVisible();
});

test("the sitemap lists published indexable pages only, and robots keeps the Dashboard out (SEO-02)", async ({
  page,
}) => {
  await page.request.get(`${WEB_URL}/sitemap.xml`);
  const open = await publishedPage(page, "Open page");
  const hidden = await publishedPage(page, "Unlisted page", { noindex: true });
  const sitemap = async () => (await page.request.get(`${WEB_URL}/sitemap.xml`)).text();
  await expect.poll(async () => (await sitemap()).includes(`/${open.slug}`)).toBe(true);
  const xml = await sitemap();
  expect(xml).not.toContain(`/${hidden.slug}`);

  expect(
    (await api(page, "post", `/admin/content/${open.id}/unpublish`, { revision: open.revision }))
      .status,
  ).toBe(200);
  await expect.poll(async () => (await sitemap()).includes(`/${open.slug}`)).toBe(false);

  const robots = await (await page.request.get(`${WEB_URL}/robots.txt`)).text();
  expect(robots).toContain("Disallow: /admin");
  expect(robots).toContain("/sitemap.xml");
});

test("maintenance mode shows a 503 page to visitors while sign-in stays open (PGS-07, PGS-08)", async ({
  page,
  browser,
}) => {
  const locale = {
    timeZone: "Asia/Kathmandu",
    workingDays: ["SUN", "MON", "TUE", "WED", "THU", "FRI"],
  };
  expect(
    (
      await api(page, "put", "/admin/settings/contact", {
        email: "hello@example.com",
        phone: "",
        location: "",
        social: [],
      })
    ).status,
  ).toBe(200);
  expect(
    (await api(page, "put", "/admin/settings/locale", { ...locale, maintenanceMode: true })).status,
  ).toBe(200);

  const visitor = await (await browser.newContext()).newPage();
  await expect
    .poll(async () => (await visitor.request.get(`${WEB_URL}/`)).status(), { timeout: 30_000 })
    .toBe(503);
  const response = await visitor.goto("/");
  expect(response?.status()).toBe(503);
  await expect(
    visitor.getByRole("heading", { level: 1, name: "The website is being updated" }),
  ).toBeVisible();
  await expect(visitor.getByRole("link", { name: "hello@example.com" })).toBeVisible();
  expect((await visitor.request.get(`${WEB_URL}/sign-in`)).status()).toBe(200);
  expect((await visitor.request.get(`${WEB_URL}/admin`, { maxRedirects: 0 })).status()).not.toBe(
    503,
  );

  expect(
    (await api(page, "put", "/admin/settings/locale", { ...locale, maintenanceMode: false }))
      .status,
  ).toBe(200);
  await expect
    .poll(async () => (await visitor.request.get(`${WEB_URL}/`)).status(), { timeout: 30_000 })
    .toBe(200);
});

for (const [name, width] of [
  ["mobile", 320],
  ["desktop", 1280],
] as const) {
  test(`the Home page, the 404 page and the maintenance page have no accessibility violations at ${name} width`, async ({
    page,
  }) => {
    await api(page, "post", "/admin/menus", { menu: "PRIMARY", label: "Start", url: "/" });
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await expectAccessible(page);
    await page.goto("/no-such-page-here");
    await expectAccessible(page);
    await page.goto("/maintenance");
    await expectAccessible(page);
  });
}
