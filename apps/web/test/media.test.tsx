import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MediaDetail } from "../src/components/admin/media/media-detail";
import { MediaField } from "../src/components/admin/media/media-field";
import { MediaLibrary } from "../src/components/admin/media/media-library";
import { messages } from "../src/lib/i18n/messages";
import type { MediaItem } from "../src/lib/media";

const adminRequest = vi.fn();
const adminUpload = vi.fn();
vi.mock("../src/lib/api/admin-client", () => ({
  adminRequest: (...a: unknown[]) => adminRequest(...a),
  adminUpload: (...a: unknown[]) => adminUpload(...a),
}));
const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, refresh: vi.fn(), push: vi.fn() }),
  usePathname: () => "/admin/media",
}));

const m = messages.media;
const storage = {
  usedBytes: 2 * 1024 * 1024,
  limitBytes: 1024 * 1024 * 1024,
  remainingBytes: 1022 * 1024 * 1024,
  items: 2,
};

function item(over: Partial<MediaItem> = {}): MediaItem {
  return {
    id: "11111111-2222-4333-8444-555555555555",
    kind: "IMAGE",
    mimeType: "image/png",
    originalName: "team.png",
    title: null,
    altText: null,
    decorative: false,
    caption: null,
    width: 200,
    height: 100,
    bytes: 2048,
    url: "https://files.test/a/original.png",
    thumbUrl: "https://files.test/a/w200.webp",
    readyForPublic: false,
    createdAt: "2026-12-30T10:00:00.000Z",
    updatedAt: "2026-12-30T10:00:00.000Z",
    ...over,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  adminRequest.mockReset();
  adminUpload.mockReset();
  adminRequest.mockResolvedValue({ ok: true, data: storage });
});

describe("MediaLibrary", () => {
  it("shows each item with its type and a warning when a picture has no alternative text", () => {
    render(
      <MediaLibrary
        initialItems={[
          item(),
          item({
            id: "b",
            kind: "DOCUMENT",
            originalName: "prices.pdf",
            thumbUrl: null,
            readyForPublic: true,
          }),
        ]}
        initialStorage={storage}
      />,
    );
    const links = screen.getAllByRole("link");
    expect(links[0]).toHaveAttribute("href", "/admin/media/11111111-2222-4333-8444-555555555555");
    expect(within(links[0]!).getByText(m.needsAlt)).toBeInTheDocument();
    expect(within(links[1]!).queryByText(m.needsAlt)).not.toBeInTheDocument();
    expect(screen.getByText("team.png")).toBeInTheDocument();
  });

  it("shows how much storage is used and left, as a labelled meter and in words", () => {
    render(<MediaLibrary initialItems={[]} initialStorage={storage} />);
    expect(screen.getByRole("meter", { name: m.storageLabel })).toBeInTheDocument();
    expect(screen.getByText(/2\.0 MB of 1\.0 GB used\. 1022\.0 MB left\./)).toBeInTheDocument();
    expect(screen.getByText(m.empty)).toBeInTheDocument();
  });

  it("says what happened to each file: added to the list, or the plain reason it was refused", async () => {
    adminUpload
      .mockResolvedValueOnce({ ok: true, data: item({ id: "new", originalName: "good.png" }) })
      .mockResolvedValueOnce({
        ok: false,
        status: 415,
        code: "unsupported_type",
        message: "That file type is not accepted. Use JPEG, PNG.",
      });
    render(<MediaLibrary initialItems={[]} initialStorage={storage} />);
    const good = new File(["x"], "good.png", { type: "image/png" });
    const bad = new File(["x"], "holiday.jpg", { type: "image/jpeg" });
    await userEvent.upload(screen.getByLabelText(m.choose, { selector: "input" }), [good, bad]);
    expect(await screen.findByText("Uploaded good.png.")).toBeInTheDocument();
    expect(
      screen.getByText(
        "holiday.jpg was not uploaded: That file type is not accepted. Use JPEG, PNG.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("good.png")).toBeInTheDocument();
    expect(adminUpload).toHaveBeenCalledTimes(2);
  });

  it("searches when asked, and says when nothing matches", async () => {
    render(<MediaLibrary initialItems={[item()]} initialStorage={storage} />);
    adminRequest.mockResolvedValueOnce({ ok: true, data: { items: [] } });
    await userEvent.type(screen.getByRole("textbox", { name: m.search }), "zzz");
    await userEvent.click(screen.getByRole("button", { name: m.searchButton }));
    expect(await screen.findByText(m.emptySearch)).toBeInTheDocument();
    expect(adminRequest).toHaveBeenCalledWith("GET", expect.stringContaining("q=zzz"));
  });
});

describe("MediaDetail", () => {
  it("saves the alternative text and says so", async () => {
    adminRequest.mockResolvedValueOnce({
      ok: true,
      data: item({ altText: "A team photo", readyForPublic: true }),
    });
    render(<MediaDetail initialItem={item()} initialUsages={[]} />);
    await userEvent.type(screen.getByLabelText(m.altField), "A team photo");
    await userEvent.click(screen.getByRole("button", { name: m.save }));
    await waitFor(() =>
      expect(adminRequest).toHaveBeenCalledWith(
        "PATCH",
        "/media/11111111-2222-4333-8444-555555555555",
        {
          title: null,
          altText: "A team photo",
          caption: null,
          decorative: false,
        },
      ),
    );
    expect(await screen.findByText(m.saved)).toBeInTheDocument();
  });

  it("lists where the item is used", () => {
    render(
      <MediaDetail
        initialItem={item()}
        initialUsages={[
          {
            type: "content",
            id: "c",
            label: "Brand Design",
            contentType: "SERVICE",
            state: "PUBLISHED",
          },
          { type: "setting", id: "site", label: "site" },
        ]}
      />,
    );
    expect(screen.getByText(/Brand Design \(published\)/)).toBeInTheDocument();
    expect(screen.getByText("Setting: site")).toBeInTheDocument();
  });

  it("asks before deleting, naming the item, and cancelling deletes nothing (IR-05)", async () => {
    render(<MediaDetail initialItem={item({ title: "Team photo" })} initialUsages={[]} />);
    await userEvent.click(screen.getByRole("button", { name: m.deleteButton }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("heading", { name: "Delete Team photo?" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: m.cancel })).toHaveFocus();
    await userEvent.click(within(dialog).getByRole("button", { name: m.cancel }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(adminRequest).not.toHaveBeenCalled();
  });

  it("deletes after confirmation and returns to the library", async () => {
    adminRequest.mockResolvedValueOnce({ ok: true, data: null });
    render(<MediaDetail initialItem={item()} initialUsages={[]} />);
    await userEvent.click(screen.getByRole("button", { name: m.deleteButton }));
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: m.deleteConfirm }),
    );
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/admin/media"));
    expect(adminRequest).toHaveBeenCalledWith(
      "DELETE",
      "/media/11111111-2222-4333-8444-555555555555",
    );
  });

  it("explains a refused delete and lists the places that use the item", async () => {
    adminRequest.mockResolvedValueOnce({
      ok: false,
      status: 409,
      code: "in_use",
      details: {
        usages: [
          {
            type: "content",
            id: "c",
            label: "Brand Design",
            contentType: "SERVICE",
            state: "DRAFT",
          },
        ],
      },
    });
    render(<MediaDetail initialItem={item()} initialUsages={[]} />);
    await userEvent.click(screen.getByRole("button", { name: m.deleteButton }));
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: m.deleteConfirm }),
    );
    expect(await screen.findByText(m.inUseTitle)).toBeInTheDocument();
    expect(screen.getAllByText(/Brand Design \(draft\)/)).toHaveLength(2); // in the notice and in "where used"
    expect(replace).not.toHaveBeenCalled();
  });

  it("replaces the file and says so", async () => {
    adminUpload.mockResolvedValueOnce({ ok: true, data: item({ originalName: "new.png" }) });
    render(<MediaDetail initialItem={item()} initialUsages={[]} />);
    await userEvent.upload(
      screen.getByLabelText(m.replaceInput, { selector: "input" }),
      new File(["x"], "new.png", { type: "image/png" }),
    );
    expect(await screen.findByText(m.replaced)).toBeInTheDocument();
    expect(adminUpload.mock.calls[0]![0]).toBe(
      "/media/11111111-2222-4333-8444-555555555555/replace",
    );
  });

  it("shows the reason a replacement was refused", async () => {
    adminUpload.mockResolvedValueOnce({
      ok: false,
      status: 422,
      code: "kind_mismatch",
      message: "Use the same kind.",
    });
    render(<MediaDetail initialItem={item()} initialUsages={[]} />);
    await userEvent.upload(
      screen.getByLabelText(m.replaceInput, { selector: "input" }),
      new File(["x"], "a.png", { type: "image/png" }),
    );
    expect(await screen.findByText("Use the same kind.")).toBeInTheDocument();
  });
});

describe("MediaField and the picker", () => {
  const ready = item({ title: "Mark", altText: "Our mark", readyForPublic: true });
  const bare = item({ id: "22222222-2222-4333-8444-555555555555", title: "No alt" });

  it("lets the Owner choose a ready picture and blocks one without alternative text", async () => {
    adminRequest.mockResolvedValue({ ok: true, data: { items: [ready, bare] } });
    const onChange = vi.fn();
    render(<MediaField label="Brand mark" hint="hint" value={null} onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: m.pickChange }));
    const dialog = await screen.findByRole("dialog");
    const buttons = await within(dialog).findAllByRole("button", { name: /Choose/ });
    const blocked = buttons.find((b) => b.getAttribute("aria-label")?.includes("No alt"));
    expect(blocked).toBeDisabled();
    expect(blocked).toHaveAccessibleName(/Needs alternative text/);
    await userEvent.click(buttons.find((b) => b.getAttribute("aria-label")?.includes("Mark"))!);
    expect(onChange).toHaveBeenCalledWith(ready.id);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows the chosen picture and lets the Owner remove it", async () => {
    adminRequest.mockResolvedValue({ ok: true, data: { item: ready } });
    const onChange = vi.fn();
    render(<MediaField label="Brand mark" hint="hint" value={ready.id} onChange={onChange} />);
    expect(await screen.findByText("Mark")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: m.pickRemove }));
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it("closes with Escape without choosing", async () => {
    adminRequest.mockResolvedValue({ ok: true, data: { items: [ready] } });
    const onChange = vi.fn();
    render(<MediaField label="Brand mark" hint="hint" value={null} onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: m.pickChange }));
    await screen.findByRole("dialog");
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });
});
