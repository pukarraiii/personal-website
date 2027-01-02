import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { API_URL, WEB_URL } from "./support/env";
import { enrolAuthenticator, resetOwner, type EnrolledOwner } from "./support/state";
import { signInUi } from "./support/ui";

// The editor frame and the rich-text editor (FR-CNT-02..13), using custom pages as the example type.
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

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

const api = async (page: Page, method: "get" | "post" | "patch", path: string, data?: unknown) => {
  const res = await page.request[method](`${API_URL}/api/v1${path}`, {
    headers: { Origin: WEB_URL },
    ...(data !== undefined ? { data } : {}),
  });
  return { status: res.status(), body: res.status() === 204 ? null : await res.json() };
};

/** Adds a page from the list and lands in its editor. */
async function newPage(page: Page, title = "Frequently asked questions") {
  await page.goto("/admin/content/page");
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/admin\/content\/page\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("textbox", { name: "Text" })).toBeVisible();
  return page.url().split("/").pop()!;
}
const body = (page: Page) => page.getByRole("textbox", { name: "Text" });

test("is reachable from the side navigation", async ({ page }) => {
  await page.goto("/admin");
  await page
    .getByRole("navigation", { name: "Dashboard", exact: true })
    .getByRole("link", { name: "Pages" })
    .click();
  await expect(page).toHaveURL(/\/admin\/content\/page$/);
  await expect(page.getByRole("heading", { level: 1, name: "Pages" })).toBeVisible();
  await expect(page.getByText("Nothing here yet.")).toBeVisible();
});

test("creates a draft, saves what is typed by itself, and keeps it after a reload", async ({
  page,
}) => {
  await newPage(page);
  await body(page).click();
  await page.keyboard.type("Opening hours are Sunday to Friday.");
  await expect(page.getByText("Unsaved changes.")).toBeVisible();
  // Saved on its own within the 30-second limit (FR-CNT-08): after a short pause it is sooner.
  await expect(page.getByText(/Saved automatically/)).toBeVisible({ timeout: 15_000 });
  await page.reload();
  await expect(body(page)).toContainText("Opening hours are Sunday to Friday.");
});

test("names what is missing when publishing is refused, then publishes once it is filled in", async ({
  page,
}) => {
  const id = await newPage(page);
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByText("Fix these before publishing")).toBeVisible();
  await expect(page.getByText("Text is required.")).toBeVisible();
  await expectAccessible(page);

  await body(page).click();
  await page.keyboard.type("Answers to common questions.");
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByText("Published.", { exact: true })).toBeVisible();
  await expect(page.getByText("State: Published")).toBeVisible();
  const live = await api(page, "get", "/public/content/page/frequently-asked-questions");
  expect(live.status).toBe(200);
  expect(JSON.stringify(live.body.content)).toContain("Answers to common questions.");
  expect((await api(page, "get", `/admin/content/${id}`)).body.state).toBe("PUBLISHED");
});

test("formats text with the toolbar, refuses an unsafe link, and stores a clean document", async ({
  page,
}) => {
  const id = await newPage(page);
  await body(page).click();
  await page.keyboard.type("Hello world");
  await page.keyboard.press("Shift+Home");
  await page.getByRole("button", { name: "Bold" }).click();
  await expect(page.getByRole("button", { name: "Bold" })).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: "Link…" }).click();
  const dialog = page.getByRole("dialog", { name: "Add a link" });
  await dialog.getByLabel("Web address").fill("javascript:alert(1)");
  await dialog.getByRole("button", { name: "Add link" }).click();
  await expect(dialog.getByText(/Use https:\/\//)).toBeVisible();
  await dialog.getByLabel("Web address").fill("https://example.com/about");
  await dialog.getByRole("button", { name: "Add link" }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(/Saved \d/)).toBeVisible();
  const saved = (await api(page, "get", `/admin/content/${id}`)).body.content.body;
  expect(JSON.stringify(saved)).toContain('"type":"bold"');
  expect(JSON.stringify(saved)).toContain("https://example.com/about");
  expect(JSON.stringify(saved)).not.toMatch(/javascript:/);
});

test("drops pasted scripts, event handlers and unsafe links", async ({ page }) => {
  const id = await newPage(page);
  await body(page).click();
  await page.evaluate(() => {
    const el = document.querySelector('[role="textbox"]') as HTMLElement;
    const data = new DataTransfer();
    data.setData(
      "text/html",
      '<p onclick="alert(1)">Safe text</p><script>alert(2)</script><a href="javascript:alert(3)">bad link</a><img src="x" onerror="alert(4)"><iframe src="https://evil.example"></iframe>',
    );
    el.dispatchEvent(
      new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }),
    );
  });
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(/Saved \d/)).toBeVisible();
  const saved = JSON.stringify((await api(page, "get", `/admin/content/${id}`)).body.content.body);
  expect(saved).toContain("Safe text");
  expect(saved).not.toMatch(/script|alert|javascript|onerror|onclick|iframe|evil/i);
});

test("adds a picture from the library, and publishing needs its alternative text", async ({
  page,
}) => {
  const id = await newPage(page);
  const uploaded = await page.request.post(`${API_URL}/api/v1/admin/media`, {
    headers: { Origin: WEB_URL },
    multipart: { file: { name: "team.png", mimeType: "image/png", buffer: PNG } },
  });
  expect(uploaded.status()).toBe(201);
  const mediaId = (await uploaded.json()).id as string;

  await body(page).click();
  await page.keyboard.type("Meet the team.");
  await page.getByRole("button", { name: "Picture…", exact: true }).click();
  const picker = page.getByRole("dialog", { name: "Choose from the library" });
  await expect(
    picker.getByRole("button", { name: /Choose team\.png\. Needs alternative text/ }),
  ).toBeDisabled();
  await picker.getByRole("button", { name: "Close" }).click();
  await api(page, "patch", `/admin/media/${mediaId}`, { altText: "The team" });
  await page.getByRole("button", { name: "Picture…", exact: true }).click();
  await page
    .getByRole("dialog", { name: "Choose from the library" })
    .getByRole("button", { name: /Choose team\.png/ })
    .click();
  await expect(page.getByText("Picture from the library")).toBeVisible();
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByText("Published.", { exact: true })).toBeVisible();
  const stored = (await api(page, "get", `/admin/content/${id}`)).body.content.body.content as {
    type: string;
    attrs?: { mediaId: string };
  }[];
  expect(stored.some((n) => n.type === "image" && n.attrs?.mediaId === mediaId)).toBe(true);
});

test("refuses a time that has passed and offers to publish now", async ({ page }) => {
  await newPage(page);
  await body(page).click();
  await page.keyboard.type("Some text.");
  await page.getByRole("button", { name: "Schedule…" }).click();
  const dialog = page.getByRole("dialog", { name: "Schedule publication" });
  await dialog.getByLabel("Publish at").fill("2001-01-01T10:00");
  await dialog.getByRole("button", { name: "Schedule", exact: true }).click();
  await expect(dialog.getByText(/already passed/)).toBeVisible();
  await expectAccessible(page);
  await dialog.getByLabel("Publish at").fill("2099-06-15T10:00");
  await dialog.getByRole("button", { name: "Schedule", exact: true }).click();
  await expect(page.getByText("State: Scheduled")).toBeVisible();
  await expect(page.getByText(/15 Jun 2099, 10:00/)).toBeVisible(); // shown in Nepal time, as typed
});

test("restores an earlier version as the working copy", async ({ page }) => {
  await newPage(page);
  await body(page).click();
  await page.keyboard.type("First wording");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(/Saved \d/)).toBeVisible();
  await page.keyboard.type(" and then a change");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(/Saved \d/)).toBeVisible();

  await page.getByRole("button", { name: "Versions…" }).click();
  const dialog = page.getByRole("dialog", { name: "Earlier versions" });
  await expectAccessible(page);
  await dialog
    .getByRole("button", { name: /Restore/ })
    .last()
    .click();
  await expect(page.getByText("Restored as your working copy.")).toBeVisible();
  await expect(body(page)).toContainText("First wording");
  await expect(body(page)).not.toContainText("and then a change");
});

test("asks what to do when someone else saved first, and keeps the text typed", async ({
  page,
}) => {
  const id = await newPage(page);
  await body(page).click();
  await page.keyboard.type("My version");
  const current = (await api(page, "get", `/admin/content/${id}`)).body;
  const theirs = await api(page, "patch", `/admin/content/${id}`, {
    revision: current.revision,
    title: "Their title",
  });
  expect(theirs.status).toBe(200);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Someone saved changes since you opened this" });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  await expectAccessible(page);
  await dialog.getByRole("button", { name: "Keep mine and save" }).click();
  await expect(dialog).toBeHidden();
  await expect(body(page)).toContainText("My version");
});

test("names the item before moving it to Trash, and it can be restored from the list", async ({
  page,
}) => {
  await newPage(page, "Old notice");
  await page.getByRole("button", { name: "Move to Trash…" }).click();
  const dialog = page.getByRole("dialog", { name: "Move Old notice to Trash?" });
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await dialog.getByRole("button", { name: "Move to Trash" }).click();
  await expect(page).toHaveURL(/\/admin\/content\/page$/);
  await expect(page.getByText("Nothing here yet.")).toBeVisible();

  await page.getByLabel("State").selectOption("TRASH");
  await page.getByRole("button", { name: /Restore/ }).click();
  await expect(page.getByText("Restored as a draft.")).toBeVisible();
});

for (const [name, width] of [
  ["320 px", 320],
  ["1280 px", 1280],
] as const) {
  test(`the list and the editor are accessible at ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await newPage(page);
    await body(page).click();
    await page.keyboard.type("Text for the page.");
    await expectAccessible(page);
    await page.getByRole("link", { name: "Back to the list" }).click();
    await expect(page.getByRole("link", { name: "Frequently asked questions" })).toBeVisible();
    await expectAccessible(page);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
}
