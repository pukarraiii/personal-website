import { expect, type Page } from "@playwright/test";
import { OWNER } from "./env";
import { totp } from "./totp";

/** Fills the sign-in form and submits it. */
export async function submitSignIn(page: Page, password = OWNER.password, email = OWNER.email) {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

/** Types the six-digit code from the authenticator and continues. */
export async function submitCode(page: Page, secret: string) {
  await page.getByLabel("Authenticator code").fill(totp(secret));
  await page.getByRole("button", { name: "Continue" }).click();
}

/** Password, then authenticator code: the whole sign-in (FR-AUT-01). */
export async function signInUi(page: Page, secret: string, password = OWNER.password) {
  await page.goto("/sign-in");
  await submitSignIn(page, password);
  await expect(page).toHaveURL(/\/sign-in\/verify/);
  await submitCode(page, secret);
  // Wait for the session to exist before the caller goes anywhere else.
  await expect(page).toHaveURL(/\/admin/);
}

/** The visible error or warning message on the page (not Next.js's hidden route announcer). */
export const noticeAlert = (page: Page) => page.locator('.tp-notice[role="alert"]');

export async function openAccountMenu(page: Page) {
  await page.getByRole("button", { name: "Account", exact: true }).click();
}

export async function signOutUi(page: Page) {
  await openAccountMenu(page);
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL(/\/sign-in\?reason=signed-out/);
}
