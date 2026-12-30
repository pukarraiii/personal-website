import { expect, test } from "@playwright/test";
import { OWNER, WEB_URL } from "./support/env";
import {
  clearMail,
  enrolAuthenticator,
  resetOwner,
  waitForMail,
  type EnrolledOwner,
} from "./support/state";
import { submitCode, submitSignIn, noticeAlert } from "./support/ui";

// UC-09: recover account access (FR-AUT-04, 11, 12). Each test starts from a fresh Owner.
let owner: EnrolledOwner;
test.beforeEach(async () => {
  await resetOwner();
  owner = await enrolAuthenticator();
});

test("signs in with a recovery code, once", async ({ page, browser }) => {
  const code = owner.recoveryCodes[0]!;

  await page.goto("/sign-in");
  await submitSignIn(page);
  await page.getByRole("button", { name: "Use a recovery code instead" }).click();
  await page.getByLabel("Recovery code").fill(code);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/admin$/);

  // The same code does not work a second time.
  const other = await browser.newContext({ baseURL: WEB_URL });
  const second = await other.newPage();
  await second.goto("/sign-in");
  await submitSignIn(second);
  await second.getByRole("button", { name: "Use a recovery code instead" }).click();
  await second.getByLabel("Recovery code").fill(code);
  await second.getByRole("button", { name: "Continue" }).click();
  await expect(noticeAlert(second)).toContainText("That recovery code is not right.");
  await other.close();
});

test("resets a forgotten password from the e-mailed link, and still asks for the code", async ({
  page,
}) => {
  await clearMail();
  await page.goto("/forgot-password");
  await page.getByLabel("Email").fill(OWNER.email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByRole("status")).toContainText("Check your email.");

  const text = await waitForMail("Reset your password");
  const link = /https?:\/\/\S+/.exec(text)![0];
  await page.goto(link);
  await expect(page).toHaveURL(/\/reset-password\?token=/);

  const next = "a brand new e2e passphrase 77";
  await page.getByLabel("New password", { exact: true }).fill(next);
  await page.getByLabel("Repeat new password").fill(next);
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page).toHaveURL(/\/sign-in\?reason=password-changed/);
  await expect(page.getByText("Your password has been changed.")).toBeVisible();

  // A reset never signs anyone in: the new password still needs the authenticator code.
  await submitSignIn(page, next);
  await expect(page).toHaveURL(/\/sign-in\/verify/);
  await submitCode(page, owner.secret);
  await expect(page).toHaveURL(/\/admin$/);
});

test("kills the reset link after one use and shows the dead-link message", async ({ page }) => {
  await clearMail();
  await page.goto("/forgot-password");
  await page.getByLabel("Email").fill(OWNER.email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  const link = /https?:\/\/\S+/.exec(await waitForMail("Reset your password"))![0];

  await page.goto(link);
  const next = "another e2e passphrase 88 ok";
  await page.getByLabel("New password", { exact: true }).fill(next);
  await page.getByLabel("Repeat new password").fill(next);
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page).toHaveURL(/reason=password-changed/);

  await page.goto(link);
  await expect(noticeAlert(page)).toContainText("This link is not valid or has expired.");
  await expect(page.getByRole("link", { name: "Ask for a new link" })).toBeVisible();
});

test("e-mails the Owner when the authenticator is turned on (FR-AUT-16)", async () => {
  const text = await waitForMail("Your sign-in security changed");
  expect(text).toContain("turned on");
});
