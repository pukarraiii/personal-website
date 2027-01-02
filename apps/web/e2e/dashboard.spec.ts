import { expect, test, type Page } from "@playwright/test";
import { API_URL, WEB_URL } from "./support/env";
import {
  enrolAuthenticator,
  expireSessions,
  resetOwner,
  type EnrolledOwner,
} from "./support/state";
import { signInUi } from "./support/ui";

// The Dashboard frame: navigation, Overview and the session care (FR-DSH-02, FR-DSH-05, FR-AUT-13).
let owner: EnrolledOwner;
test.beforeEach(async ({ page }) => {
  await resetOwner();
  owner = await enrolAuthenticator();
  await signInUi(page, owner.secret);
});

const sideNav = (page: Page) => page.getByRole("navigation", { name: "Dashboard", exact: true });

/** Calls the API as the signed-in browser does: its cookies, and the website's origin. */
async function api(page: Page, path: string, body: object) {
  const res = await page.request.post(`${API_URL}/api/v1${path}`, {
    data: body,
    headers: { Origin: WEB_URL },
  });
  expect(res.ok(), `${path}: ${res.status()}`).toBe(true);
  return (await res.json()) as { id: string; revision: number };
}

/** A one-paragraph rich-text document, enough to satisfy the publish rules. */
const TEXT = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

test.describe("navigation", () => {
  test("lists the pages that exist and marks the current one", async ({ page }) => {
    await page.goto("/admin");
    const nav = sideNav(page);
    await expect(nav.getByRole("link")).toHaveText([
      "Overview",
      "Home page",
      "Profile",
      "Projects",
      "Services",
      "Testimonials",
      "Pages",
      "Menus",
      "Redirects",
      "Categories and tags",
      "Media library",
      "General Settings",
      "Account Settings",
      "Audit log",
    ]);
    await expect(nav.getByRole("link", { name: "Overview" })).toHaveAttribute(
      "aria-current",
      "page",
    );

    await nav.getByRole("link", { name: "Audit log" }).click();
    await expect(page).toHaveURL(/\/admin\/audit$/);
    await expect(page.getByRole("heading", { level: 1, name: "Audit log" })).toBeVisible();
    await expect(sideNav(page).getByRole("link", { name: "Audit log" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(sideNav(page).getByRole("link", { name: "Overview" })).not.toHaveAttribute(
      "aria-current",
    );
  });

  test("becomes a drawer on a phone: focus, Escape and links behave", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto("/admin");
    await expect(sideNav(page)).toBeHidden();

    const burger = page.getByRole("button", { name: "Open menu" });
    await burger.click();
    const drawer = page.getByRole("navigation", { name: "Dashboard menu" });
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole("button", { name: "Close" })).toBeFocused();
    await expect(page.locator("main")).toHaveAttribute("inert", "");

    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
    await expect(burger).toBeFocused();

    await burger.click();
    await drawer.getByRole("link", { name: "General Settings" }).click();
    await expect(page).toHaveURL(/\/admin\/settings$/);
    await expect(drawer).toBeHidden();
  });
});

test.describe("overview", () => {
  test("shows how much content is in each state and what is scheduled", async ({ page }) => {
    await page.goto("/admin");
    const counts = page.getByRole("table");
    for (const state of ["Drafts", "Scheduled", "Published", "Unpublished", "In Trash"]) {
      await expect(counts.getByRole("row", { name: new RegExp(`${state}\\s+0`) })).toBeVisible();
    }
    await expect(page.getByText("Nothing is scheduled.")).toBeVisible();
    await expect(page.getByText("Nothing needs your attention.")).toBeVisible();

    await api(page, "/admin/content", { type: "SERVICE", title: "A draft" });
    const live = await api(page, "/admin/content", {
      type: "SERVICE",
      title: "A live one",
      content: { shortDescription: "Short", description: TEXT("Full") },
    });
    await api(page, `/admin/content/${live.id}/publish`, { revision: live.revision });
    const later = await api(page, "/admin/content", {
      type: "PAGE",
      title: "Launch day",
      content: { body: TEXT("Launching") },
    });
    await api(page, `/admin/content/${later.id}/schedule`, {
      revision: later.revision,
      scheduledFor: "2031-06-15T08:00:00.000Z",
    });

    await page.reload();
    await expect(counts.getByRole("row", { name: /Drafts\s+1/ })).toBeVisible();
    await expect(counts.getByRole("row", { name: /Scheduled\s+1/ })).toBeVisible();
    await expect(counts.getByRole("row", { name: /Published\s+1/ })).toBeVisible();
    const item = page.getByRole("listitem").filter({ hasText: "Launch day" });
    await expect(item).toContainText("(Page)");
    await expect(item).toContainText("15 Jun 2031, 13:45"); // site time zone, not UTC
  });

  test("points out failed sign-ins and links to the matching part of the audit log", async ({
    page,
  }) => {
    for (let i = 0; i < 2; i += 1) {
      await page.request.post(`${API_URL}/api/v1/auth/sign-in/email`, {
        data: { email: "owner@example.test", password: "not the password at all" },
        headers: { Origin: WEB_URL },
      });
    }
    await page.goto("/admin");
    await expect(page.getByText("2 failed sign-ins in the last 7 days.")).toBeVisible();
    await page.getByRole("link", { name: "See the audit log" }).first().click();
    await expect(page).toHaveURL(/\/admin\/audit\?action=auth\.sign_in_failed/);
    await expect(page.getByLabel("Action")).toHaveValue("auth.sign_in_failed");
    await expect(page.getByRole("cell", { name: "Sign-in failed" }).first()).toBeVisible();
  });
});

test.describe("looking after the session", () => {
  test("asks 'Stay signed in?' before the idle limit, and staying keeps the session", async ({
    page,
  }) => {
    await page.clock.install();
    await page.goto("/admin");
    await page.clock.fastForward("26:00");

    const dialog = page.getByRole("dialog", { name: "Stay signed in?" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("minutes");
    await expect(dialog.getByRole("button", { name: "Stay signed in" })).toBeFocused();

    await dialog.getByRole("button", { name: "Stay signed in" }).click();
    await expect(dialog).toBeHidden();
    await page.goto("/admin/account");
    await expect(page).toHaveURL(/\/admin\/account$/);
  });

  test("Escape on the question means stay signed in", async ({ page }) => {
    await page.clock.install();
    await page.goto("/admin");
    await page.clock.fastForward("26:00");
    await expect(page.getByRole("dialog", { name: "Stay signed in?" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();
  });

  test("says the session ended, and signing in again returns to the same page", async ({
    page,
  }) => {
    await page.goto("/admin/settings");
    await page.clock.install();
    await expireSessions(); // the server has ended it (unused for too long)
    await page.clock.fastForward("31:00");

    const dialog = page.getByRole("dialog", { name: "Sign in again to continue" });
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeVisible(); // nothing can be dismissed by accident

    await dialog.getByRole("button", { name: "Sign in again" }).click();
    await expect(page).toHaveURL(/\/sign-in\?reason=expired&next=%2Fadmin%2Fsettings/);
    await expect(page.getByText("Your session ended.")).toBeVisible();
  });
});
