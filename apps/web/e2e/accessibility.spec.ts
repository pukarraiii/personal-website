import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { OWNER, WEB_URL } from "./support/env";
import {
  enrolAuthenticator,
  expireSessions,
  makeSessionsStale,
  resetOwner,
  type EnrolledOwner,
} from "./support/state";
import { openAccountMenu, signInUi, submitSignIn, noticeAlert } from "./support/ui";

// WCAG 2.2 AA on every auth and Dashboard page type (NFR-INT-01), at the smallest supported width
// (320 px) and a desktop width, in both themes. The theme follows the device on first visit.
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const SIZES = [
  { name: "320 px", width: 320, height: 640 },
  { name: "1280 px", width: 1280, height: 800 },
];
const SCHEMES = ["dark", "light"] as const;

async function expectAccessible(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  const summary = results.violations.map(
    (v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`,
  );
  expect(summary, "axe violations").toEqual([]);
}

/** FR-NAV / WCAG 1.4.10: nothing scrolls sideways at 320 px. */
async function expectNoSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

async function newContext(
  browser: Browser,
  size: (typeof SIZES)[number],
  scheme: (typeof SCHEMES)[number],
  storageState?: Awaited<ReturnType<BrowserContext["storageState"]>>,
) {
  return browser.newContext({
    baseURL: WEB_URL,
    viewport: { width: size.width, height: size.height },
    colorScheme: scheme,
    ...(storageState ? { storageState } : {}),
  });
}

test.describe("signed out pages", () => {
  test.describe.configure({ mode: "serial" });
  test.beforeAll(async () => {
    await resetOwner();
    await enrolAuthenticator();
  });

  const pages = [
    ["sign in", "/sign-in"],
    ["code step", "/sign-in/verify"],
    ["forgot password", "/forgot-password"],
    ["reset password, form", "/reset-password?token=abc"],
    ["reset password, dead link", "/reset-password"],
  ] as const;

  for (const size of SIZES) {
    for (const scheme of SCHEMES) {
      for (const [name, path] of pages) {
        test(`${name} at ${size.name}, ${scheme}`, async ({ browser }) => {
          const context = await newContext(browser, size, scheme);
          const page = await context.newPage();
          await page.goto(path);
          await expectAccessible(page);
          await expectNoSidewaysScroll(page);
          await context.close();
        });
      }
    }
  }

  test("sign in with an error and the server-starting notice stay accessible", async ({
    browser,
  }) => {
    const context = await newContext(browser, SIZES[0]!, "dark");
    const page = await context.newPage();
    await page.goto("/sign-in");
    await submitSignIn(page, "not the password at all");
    await expect(noticeAlert(page)).toBeVisible();
    await expectAccessible(page);
    await context.close();
  });
});

test.describe("signed in pages", () => {
  test.describe.configure({ mode: "serial" });
  let owner: EnrolledOwner;
  let state: Awaited<ReturnType<BrowserContext["storageState"]>>;

  test.beforeAll(async ({ browser }) => {
    await resetOwner();
    owner = await enrolAuthenticator();
    const context = await browser.newContext({ baseURL: WEB_URL });
    await signInUi(await context.newPage(), owner.secret);
    state = await context.storageState();
    await context.close();
  });

  const pages = [
    ["overview", "/admin"],
    ["account settings", "/admin/account"],
    ["audit log", "/admin/audit"],
    ["general settings", "/admin/settings"],
    ["media library", "/admin/media"],
  ] as const;

  for (const size of SIZES) {
    for (const scheme of SCHEMES) {
      for (const [name, path] of pages) {
        test(`${name} at ${size.name}, ${scheme}`, async ({ browser }) => {
          const context = await newContext(browser, size, scheme, state);
          const page = await context.newPage();
          await page.goto(path);
          // Not redirected to sign-in: the page under test is the one on screen.
          await expect(page).toHaveURL(new RegExp(`${path}$`));
          await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
          await expectAccessible(page);
          await expectNoSidewaysScroll(page);
          await context.close();
        });
      }
    }
  }

  test("the account menu is accessible and closes with Escape", async ({ browser }) => {
    const context = await newContext(browser, SIZES[0]!, "dark", state);
    const page = await context.newPage();
    await page.goto("/admin/account");
    await expect(page).toHaveURL(/\/admin\/account$/);
    await openAccountMenu(page);
    const menu = page.locator("#account-menu");
    await expect(menu.getByRole("link", { name: "Account Settings" })).toBeVisible();
    await expectAccessible(page);
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(page.getByRole("button", { name: "Account", exact: true })).toBeFocused();
    await context.close();
  });

  test("the navigation drawer is accessible at 320 px", async ({ browser }) => {
    const context = await newContext(browser, SIZES[0]!, "dark", state);
    const page = await context.newPage();
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/admin$/);
    await page.getByRole("button", { name: "Open menu" }).click();
    await expect(page.getByRole("navigation", { name: "Dashboard menu" })).toBeVisible();
    await expectAccessible(page);
    await context.close();
  });

  test("the idle question and the session-ended dialog are accessible", async ({ browser }) => {
    for (const size of SIZES) {
      const context = await newContext(browser, size, "dark", state);
      const page = await context.newPage();
      await page.clock.install();
      await page.goto("/admin");
      await expect(page).toHaveURL(/\/admin$/);
      await page.clock.fastForward("26:00");
      await expect(page.getByRole("dialog", { name: "Stay signed in?" })).toBeVisible();
      await expectAccessible(page);

      await expireSessions();
      await page.clock.fastForward("31:00");
      await expect(page.getByRole("dialog", { name: "Sign in again to continue" })).toBeVisible();
      await expectAccessible(page);
      await context.close();
      // Sign the shared state in again for the next size.
      const fresh = await browser.newContext({ baseURL: WEB_URL });
      await signInUi(await fresh.newPage(), owner.secret);
      state = await fresh.storageState();
      await fresh.close();
    }
  });

  test("the sign-in-again dialog is accessible at 320 px and 1280 px", async ({ browser }) => {
    for (const size of SIZES) {
      const context = await newContext(browser, size, "dark", state);
      const page = await context.newPage();
      await page.goto("/admin/account");
      await expect(page).toHaveURL(/\/admin\/account$/);
      await makeSessionsStale();
      await page.getByLabel("Current password").fill(OWNER.password);
      await page.getByLabel("New password", { exact: true }).fill("an e2e axe passphrase 55");
      await page.getByLabel("Repeat new password").fill("an e2e axe passphrase 55");
      await page.getByRole("button", { name: "Change password" }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await expectAccessible(page);
      await context.close();
    }
  });
});

test.describe("authenticator set-up", () => {
  test.describe.configure({ mode: "serial" });
  test.beforeAll(async () => {
    await resetOwner(); // an Owner with no authenticator yet
  });

  for (const size of SIZES) {
    for (const scheme of SCHEMES) {
      test(`both steps at ${size.name}, ${scheme}`, async ({ browser }) => {
        const context = await newContext(browser, size, scheme);
        const page = await context.newPage();
        await page.goto("/sign-in");
        await submitSignIn(page);
        await expect(page).toHaveURL(/\/setup-authenticator$/);
        await expectAccessible(page);

        await page.getByLabel("Password", { exact: true }).fill(OWNER.password);
        await page.getByRole("button", { name: "Continue" }).click();
        await expect(page.getByRole("img", { name: /QR code/ })).toBeVisible();
        await expectAccessible(page);
        await expectNoSidewaysScroll(page);
        await context.close();
      });
    }
  }
});
