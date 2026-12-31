import { expect, test } from "@playwright/test";
import { enrolAuthenticator, resetOwner, type EnrolledOwner } from "./support/state";
import { signInUi, signOutUi, submitSignIn, noticeAlert } from "./support/ui";

// UC-03: sign in to the Dashboard (FR-AUT-01, 02, 10, ACC-02, 04).
let owner: EnrolledOwner;
test.beforeAll(async () => {
  await resetOwner();
  owner = await enrolAuthenticator();
});

test("signs in with the password, then the authenticator code", async ({ page }) => {
  await signInUi(page, owner.secret);
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();
});

test("gives one message for a wrong password and an unknown e-mail", async ({ page }) => {
  await page.goto("/sign-in");
  await submitSignIn(page, "not the password at all");
  const wrong = noticeAlert(page);
  await expect(wrong).toContainText("The email or password is incorrect.");

  await page.getByLabel("Email").fill("nobody@example.test");
  await page.getByLabel("Password", { exact: true }).fill("not the password at all");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(wrong).toContainText("The email or password is incorrect.");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("names each empty field and keeps the page on sign-in", async ({ page }) => {
  await page.goto("/sign-in");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Enter your email address.")).toBeVisible();
  await expect(page.getByText("Enter your password.")).toBeVisible();
});

test("refuses a wrong authenticator code and offers to start again", async ({ page }) => {
  await page.goto("/sign-in");
  await submitSignIn(page);
  await expect(page).toHaveURL(/\/sign-in\/verify/);
  await page.getByLabel("Authenticator code").fill("000000");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(noticeAlert(page)).toContainText("That code is not right or has expired.");
  await expect(page.getByRole("link", { name: "Start again" })).toBeVisible();
});

test("shows nothing of the Dashboard to someone who is signed out", async ({ page }) => {
  for (const path of ["/admin", "/admin/account", "/admin/audit"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/sign-in$/);
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  }
});

test("signs out for real: the Dashboard is closed again", async ({ page }) => {
  await signInUi(page, owner.secret);
  await expect(page).toHaveURL(/\/admin$/);
  await signOutUi(page);
  await expect(page.getByText("You have signed out.")).toBeVisible();
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/sign-in$/);
});
