import { expect, test } from "@playwright/test";
import { API_URL } from "./support/env";
import { enrolAuthenticator, resetOwner, type EnrolledOwner } from "./support/state";
import { signInUi } from "./support/ui";

// General Settings (FR-SET-01, 02, 06, 07). Each test starts from a fresh Owner.
let owner: EnrolledOwner;
test.beforeEach(async ({ page }) => {
  await resetOwner();
  owner = await enrolAuthenticator();
  await signInUi(page, owner.secret);
  await page.goto("/admin/settings");
  await expect(page).toHaveURL(/\/admin\/settings$/);
});

const publicSettings = async (request: import("@playwright/test").APIRequestContext) =>
  (await (await request.get(`${API_URL}/api/v1/public/settings`)).json()).settings;

test("is reachable from the side navigation", async ({ page }) => {
  await page.goto("/admin");
  await page
    .getByRole("navigation", { name: "Dashboard", exact: true })
    .getByRole("link", { name: "General Settings" })
    .click();
  await expect(page).toHaveURL(/\/admin\/settings$/);
  await expect(page.getByRole("heading", { level: 1, name: "General Settings" })).toBeVisible();
});

test("starts with no colours, contact details or links invented for the Owner", async ({
  page,
}) => {
  await expect(page.getByLabel("Accent colour")).toHaveValue("");
  await expect(page.getByLabel("Background colour")).toHaveValue("");
  await expect(page.getByLabel("Text colour")).toHaveValue("");
  await expect(page.getByLabel("Email address")).toHaveValue("");
  await expect(page.getByLabel("Phone number")).toHaveValue("");
  await expect(page.getByText("No links yet.")).toBeVisible();
});

test("saves the site name, keeps it after a reload, and shows it to visitors", async ({
  page,
  request,
}) => {
  const field = page.getByLabel("Site name", { exact: true });
  await field.fill("Studio Pukar");
  await page
    .getByRole("region", { name: "Website name" })
    .getByRole("button", { name: "Save" })
    .click();
  await expect(page.getByText("Saved.")).toBeVisible();

  await page.reload();
  await expect(page.getByLabel("Site name", { exact: true })).toHaveValue("Studio Pukar");
  expect((await publicSettings(request)).site.name).toBe("Studio Pukar");
});

test("warns about hard-to-read colours as they are typed, and still saves them", async ({
  page,
  request,
}) => {
  const region = page.getByRole("region", { name: "Colours and typeface" });
  await region.getByLabel("Background colour").fill("#ffffff");
  await region.getByLabel("Text colour").fill("#777777");
  await expect(region.getByText("These colours may be hard to read.")).toBeVisible();
  await expect(region.getByText(/contrast of 4\.48:1/)).toBeVisible();

  await region.getByRole("button", { name: "Save" }).click();
  await expect(region.getByText("Saved.")).toBeVisible();
  expect((await publicSettings(request)).theme.text).toBe("#777777");

  await region.getByLabel("Text colour").fill("#1b1e21");
  await expect(region.getByText("These colours may be hard to read.")).toBeHidden();
});

test("refuses a link that is not https and keeps what was typed", async ({ page }) => {
  const region = page.getByRole("region", { name: "Contact details and links" });
  await region.getByRole("button", { name: "Add a link" }).click();
  await region.getByLabel("Name of the link 1").fill("My site");
  await region.getByLabel("Web address 1").fill("http://plain.example");
  await region.getByRole("button", { name: "Save" }).click();
  await expect(region.getByText("Use a link that starts with https://")).toBeVisible();
  await expect(region.getByLabel("Web address 1")).toHaveValue("http://plain.example");

  await region.getByLabel("Web address 1").fill("https://site.example");
  await region.getByRole("button", { name: "Save" }).click();
  await expect(region.getByText("Saved.")).toBeVisible();
});

test("saves contact details and shows them to visitors", async ({ page, request }) => {
  const region = page.getByRole("region", { name: "Contact details and links" });
  await region.getByLabel("Email address").fill("hello@example.com");
  await region.getByLabel("Location").fill("Kathmandu");
  await region.getByRole("button", { name: "Save" }).click();
  await expect(region.getByText("Saved.")).toBeVisible();
  const contact = (await publicSettings(request)).contact;
  expect(contact).toMatchObject({ email: "hello@example.com", location: "Kathmandu", phone: null });
});

test("says what maintenance mode does and saves working days", async ({ page, request }) => {
  const region = page.getByRole("region", { name: "Time, working days and maintenance" });
  await region.getByLabel("Maintenance mode").check();
  await expect(region.getByText(/visitors cannot see the website/i)).toBeVisible();
  await region.getByLabel("Sunday").uncheck();
  await region.getByRole("button", { name: "Save" }).click();
  await expect(region.getByText("Saved.")).toBeVisible();

  const locale = (await publicSettings(request)).locale;
  expect(locale.maintenanceMode).toBe(true);
  expect(locale.workingDays).toEqual(["MON", "TUE", "WED", "THU", "FRI"]);
  expect(locale.timeZone).toBe("Asia/Kathmandu");
});
