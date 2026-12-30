import { expect, test } from "@playwright/test";
import { OWNER, WEB_URL } from "./support/env";
import {
  enrolAuthenticator,
  makeSessionsStale,
  resetOwner,
  waitForMail,
  type EnrolledOwner,
} from "./support/state";
import { totp } from "./support/totp";
import { signInUi, submitCode, submitSignIn, noticeAlert } from "./support/ui";

// Account Settings (FR-AUT-04, 12, 14, 15, 16). Each test starts from a fresh Owner.
let owner: EnrolledOwner;
test.beforeEach(async () => {
  await resetOwner();
  owner = await enrolAuthenticator();
});

async function fillPasswordChange(page: import("@playwright/test").Page, next: string) {
  await page.getByLabel("Current password").fill(OWNER.password);
  await page.getByLabel("New password", { exact: true }).fill(next);
  await page.getByLabel("Repeat new password").fill(next);
  await page.getByRole("button", { name: "Change password" }).click();
}

test("asks for a new sign-in before a password change and comes back to the same page", async ({
  page,
}) => {
  await signInUi(page, owner.secret);
  await page.goto("/admin/account");
  await makeSessionsStale();

  const next = "a changed e2e passphrase 12";
  await fillPasswordChange(page, next);
  const dialog = page.getByRole("dialog", { name: "Sign in again to continue" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Sign in again" })).toBeFocused();

  // Escape is the safe choice: the dialog closes and what was typed is still there.
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByLabel("New password", { exact: true })).toHaveValue(next);

  await page.getByRole("button", { name: "Change password" }).click();
  await dialog.getByRole("button", { name: "Sign in again" }).click();
  await expect(page).toHaveURL(/\/sign-in\?reason=reauth&next=%2Fadmin%2Faccount/);
  await expect(page.getByText("Sign in again to continue.")).toBeVisible();

  await submitSignIn(page);
  await expect(page).toHaveURL(/\/sign-in\/verify\?next=%2Fadmin%2Faccount/);
  await submitCode(page, owner.secret);
  await expect(page).toHaveURL(/\/admin\/account$/);
});

test("changes the password, signs out everywhere and accepts only the new one", async ({
  page,
}) => {
  await signInUi(page, owner.secret);
  await page.goto("/admin/account");
  const next = "a changed e2e passphrase 34";
  await fillPasswordChange(page, next);
  await expect(page).toHaveURL(/\/sign-in\?reason=password-changed/);
  await expect(page.getByText("Your password has been changed.")).toBeVisible();

  await page.goto("/admin");
  await expect(page).toHaveURL(/\/sign-in$/);

  await submitSignIn(page, OWNER.password);
  await expect(noticeAlert(page)).toContainText("The email or password is incorrect.");
  await submitSignIn(page, next);
  await submitCode(page, owner.secret);
  await expect(page).toHaveURL(/\/admin$/);

  const mail = await waitForMail("Your password was changed");
  expect(mail).not.toContain(next);
});

test("explains each problem and links to the field", async ({ page }) => {
  await signInUi(page, owner.secret);
  await page.goto("/admin/account");
  await page.getByLabel("Current password").fill(OWNER.password);
  await page.getByLabel("New password", { exact: true }).fill("short");
  await page.getByLabel("Repeat new password").fill("different");
  await page.getByRole("button", { name: "Change password" }).click();

  await expect(page.getByText("Password not changed. Correct 2 fields.")).toBeVisible();
  await page.getByRole("button", { name: /^New password: / }).click();
  await expect(page.getByLabel("New password", { exact: true })).toBeFocused();
});

test("lists sessions and signs out the other devices", async ({ page, browser }) => {
  await signInUi(page, owner.secret);

  const other = await browser.newContext({ baseURL: WEB_URL });
  const second = await other.newPage();
  await signInUi(second, owner.secret);
  await expect(second).toHaveURL(/\/admin$/);

  await page.goto("/admin/account");
  const sessions = page.getByRole("region", { name: "Active sessions" });
  // Header row + three sessions: this browser, the second browser, and the API session the test
  // used to enrol the authenticator.
  await expect(sessions.getByRole("row")).toHaveCount(4);
  await expect(sessions.getByText("This session")).toBeVisible();

  await sessions.getByRole("button", { name: "Sign out other sessions" }).click();
  await expect(page.getByText("Other sessions were signed out.")).toBeVisible();
  await expect(sessions.getByRole("row")).toHaveCount(2); // header + this session

  await second.goto("/admin");
  await expect(second).toHaveURL(/\/sign-in$/);
  await other.close();
});

test("alerts the Owner by e-mail about a sign-in from a new device", async ({ browser }) => {
  // The first context counts as the known device; a different browser and system is new.
  const known = await browser.newContext({
    baseURL: WEB_URL,
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
  });
  await signInUi(await known.newPage(), owner.secret);

  const fresh = await browser.newContext({
    baseURL: WEB_URL,
    userAgent: "Mozilla/5.0 (X11; Linux x86_64; rv:131.0) Gecko/20100101 Firefox/131.0",
  });
  await signInUi(await fresh.newPage(), owner.secret);

  const mail = await waitForMail("New sign-in to your dashboard");
  expect(mail).toContain("Firefox on Linux");
  await known.close();
  await fresh.close();
});

test("replaces the recovery codes and shows the new ones once", async ({ page }) => {
  await signInUi(page, owner.secret);
  await page.goto("/admin/account");
  const region = page.getByRole("region", { name: "Recovery codes" });
  await region.getByLabel("Password", { exact: true }).fill(OWNER.password);
  await region.getByRole("button", { name: "Replace recovery codes" }).click();
  await expect(region.getByRole("heading", { name: "Your new recovery codes" })).toBeVisible();
  await expect(region.getByRole("listitem")).toHaveCount(owner.recoveryCodes.length);
});

test("replaces the authenticator by setting up a new one", async ({ page }) => {
  await signInUi(page, owner.secret);
  await page.goto("/admin/account");
  const region = page.getByRole("region", { name: "Authenticator app" });
  await region.getByLabel("Password", { exact: true }).fill(OWNER.password);
  await region.getByRole("button", { name: "Replace authenticator" }).click();
  await expect(page).toHaveURL(/\/setup-authenticator$/);

  // Admin access stays closed until the new app is confirmed.
  await page.getByLabel("Password", { exact: true }).fill(OWNER.password);
  await page.getByRole("button", { name: "Continue" }).click();
  const key = (await page.locator(".setup-key").innerText()).trim();
  expect(key).not.toBe(owner.secret);
  await page.getByLabel("Code from the app").fill(totp(key));
  await page.getByRole("button", { name: "Turn on" }).click();
  await page.getByLabel("I have saved my recovery codes").check();
  await page.getByRole("button", { name: "Go to the dashboard" }).click();
  await expect(page).toHaveURL(/\/admin$/);

  const mail = await waitForMail("Your sign-in security changed");
  expect(mail).toMatch(/turned (on|off)/);
});

test("shows the audit log read-only, with filters", async ({ page }) => {
  await signInUi(page, owner.secret);
  await page.goto("/admin/audit");
  await expect(page.getByRole("heading", { name: "Audit log" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "Signed in" }).first()).toBeVisible();

  await page.getByLabel("Result").selectOption("failure");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(page).toHaveURL(/outcome=failure/);
  await expect(page.getByText("No entries match these filters.")).toBeVisible();
  await expect(page.getByRole("button", { name: /delete|remove|edit/i })).toHaveCount(0);
});
