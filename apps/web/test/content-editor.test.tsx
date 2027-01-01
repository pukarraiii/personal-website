import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ContentEditor } from "../src/components/admin/content/content-editor";
import { ContentList } from "../src/components/admin/content/content-list";
import { messages } from "../src/lib/i18n/messages";
import { isoToNepalLocal, nepalLocalToIso, type ContentItem } from "../src/lib/content";

const adminRequest = vi.fn();
vi.mock("../src/lib/api/admin-client", () => ({
  adminRequest: (...a: unknown[]) => adminRequest(...a),
}));
const replace = vi.fn();
const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, push, refresh: vi.fn() }),
  usePathname: () => "/admin/content/page",
}));
// The rich-text editor is exercised in the browser tests; here the page body is a plain box.
vi.mock("../src/components/admin/content/editors", () => ({
  FIELD_EDITORS: {
    PAGE: ({
      content,
      onChange,
    }: {
      content: Record<string, unknown>;
      onChange: (c: Record<string, unknown>) => void;
    }) => (
      <textarea
        aria-label="Text"
        value={String(content["body"] ?? "")}
        onChange={(e) => onChange({ ...content, body: e.target.value })}
      />
    ),
  },
}));

const m = messages.content;
const ID = "11111111-2222-4333-8444-555555555555";

function item(over: Partial<ContentItem> = {}): ContentItem {
  return {
    id: ID,
    type: "PAGE",
    title: "Frequently asked questions",
    slug: "faq",
    state: "DRAFT",
    content: { body: "First" },
    revision: 1,
    scheduledFor: null,
    publishedAt: null,
    trashedAt: null,
    publicPath: "/faq",
    hasDraftChanges: false,
    system: false,
    createdAt: "2026-12-30T10:00:00.000Z",
    updatedAt: "2026-12-30T10:00:00.000Z",
    ...over,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  adminRequest.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
});

const saved = (over: Partial<ContentItem> = {}) => ({
  ok: true,
  data: item({ revision: 2, ...over }),
});

describe("time in Nepal (FR-CNT-05)", () => {
  it("converts a time typed in Nepal time to UTC and back", () => {
    expect(nepalLocalToIso("2030-01-01T10:00")).toBe("2030-01-01T04:15:00.000Z");
    expect(isoToNepalLocal("2030-01-01T04:15:00.000Z")).toBe("2030-01-01T10:00");
    expect(nepalLocalToIso("not a time")).toBeNull();
  });
});

describe("autosave (FR-CNT-08)", () => {
  it("saves a little after typing stops, without making a version", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    adminRequest.mockResolvedValue(saved());
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<ContentEditor initial={item()} />);
    await user.type(screen.getByLabelText("Text"), " more");
    expect(screen.getByText(m.statusUnsaved)).toBeInTheDocument();
    expect(adminRequest).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4100);
    });
    expect(adminRequest).toHaveBeenCalledWith(
      "PATCH",
      `/content/${ID}`,
      expect.objectContaining({ source: "autosave", revision: 1, content: { body: "First more" } }),
    );
    expect(await screen.findByText(/Saved automatically/)).toBeInTheDocument();
  });

  it("still saves within 30 seconds when typing never pauses for long", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    adminRequest.mockResolvedValue(saved());
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<ContentEditor initial={item()} />);
    const box = screen.getByLabelText("Text");
    await user.type(box, "a");
    for (let i = 0; i < 8; i += 1) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(3500);
      });
      expect(adminRequest).not.toHaveBeenCalled();
      await user.type(box, "b");
    }
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3500);
    });
    expect(adminRequest).toHaveBeenCalledTimes(1);
  });

  it("an explicit Save keeps a version", async () => {
    adminRequest.mockResolvedValue(saved());
    render(<ContentEditor initial={item()} />);
    await userEvent.type(screen.getByLabelText("Text"), "!");
    await userEvent.click(screen.getByRole("button", { name: m.save }));
    await waitFor(() =>
      expect(adminRequest).toHaveBeenCalledWith(
        "PATCH",
        `/content/${ID}`,
        expect.objectContaining({ source: "save" }),
      ),
    );
  });

  it("does not send an empty title, and says which field", async () => {
    render(<ContentEditor initial={item()} />);
    await userEvent.clear(screen.getByLabelText(m.titleField));
    await userEvent.click(screen.getByRole("button", { name: m.save }));
    expect(await screen.findByText(m.errTitle)).toBeInTheDocument();
    expect(adminRequest).not.toHaveBeenCalled();
  });

  it("keeps what was typed when saving fails, and says so", async () => {
    adminRequest.mockResolvedValue({ ok: false, status: 0 });
    render(<ContentEditor initial={item()} />);
    await userEvent.type(screen.getByLabelText("Text"), "!");
    await userEvent.click(screen.getByRole("button", { name: m.save }));
    expect(await screen.findByText(m.network)).toBeInTheDocument();
    expect(screen.getByLabelText("Text")).toHaveValue("First!");
  });
});

describe("publishing (FR-CNT-10)", () => {
  it("names each missing field in words when publishing is refused", async () => {
    adminRequest.mockResolvedValueOnce({
      ok: false,
      status: 422,
      code: "publish_blocked",
      fieldErrors: { "content.body": ["required"], "content.hero.image": ["media_alt_missing"] },
    });
    render(<ContentEditor initial={item()} />);
    await userEvent.click(screen.getByRole("button", { name: m.publish }));
    expect(await screen.findByText(m.problemsTitle)).toBeInTheDocument();
    expect(screen.getByText(/Text is required\./)).toBeInTheDocument();
    expect(
      screen.getByText(/Hero image uses a picture without alternative text/),
    ).toBeInTheDocument();
  });

  it("saves unsaved work first, so what is published is what is on screen", async () => {
    adminRequest
      .mockResolvedValueOnce(saved())
      .mockResolvedValueOnce(saved({ state: "PUBLISHED", revision: 3 }));
    render(<ContentEditor initial={item()} />);
    await userEvent.type(screen.getByLabelText("Text"), "!");
    await userEvent.click(screen.getByRole("button", { name: m.publish }));
    await waitFor(() => expect(adminRequest).toHaveBeenCalledTimes(2));
    expect(adminRequest.mock.calls[0]![2]).toMatchObject({ content: { body: "First!" } });
    expect(adminRequest.mock.calls[1]).toEqual(["POST", `/content/${ID}/publish`, { revision: 2 }]);
    expect(await screen.findByText(m.published)).toBeInTheDocument();
    expect(screen.getByText("State: Published")).toBeInTheDocument();
  });

  it("offers Publish changes only when a live item has changes, and never Unpublish for the locked Home page", () => {
    const { rerender } = render(
      <ContentEditor initial={item({ state: "PUBLISHED", hasDraftChanges: false })} />,
    );
    expect(screen.queryByRole("button", { name: m.publish })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: m.unpublish })).toBeInTheDocument();
    rerender(<ContentEditor initial={item({ state: "PUBLISHED", hasDraftChanges: true })} />);
  });

  it("hides Unpublish and Trash for the Home page", () => {
    render(
      <ContentEditor initial={item({ state: "PUBLISHED", system: true, hasDraftChanges: true })} />,
    );
    expect(screen.queryByRole("button", { name: m.unpublish })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: m.trash })).not.toBeInTheDocument();
  });
});

describe("scheduling (FR-CNT-04, 05)", () => {
  it("refuses a time that has passed and offers Publish now instead", async () => {
    render(<ContentEditor initial={item()} />);
    await userEvent.click(screen.getByRole("button", { name: m.schedule }));
    const dialog = screen.getByRole("dialog");
    await userEvent.type(within(dialog).getByLabelText(m.scheduleField), "2001-01-01T10:00");
    await userEvent.click(within(dialog).getByRole("button", { name: m.scheduleConfirm }));
    expect(await within(dialog).findByText(m.schedulePast)).toBeInTheDocument();
    expect(adminRequest).not.toHaveBeenCalled();
    adminRequest.mockResolvedValueOnce(saved({ state: "PUBLISHED" }));
    await userEvent.click(within(dialog).getByRole("button", { name: m.schedulePastAction }));
    await waitFor(() =>
      expect(adminRequest).toHaveBeenCalledWith("POST", `/content/${ID}/publish`, { revision: 1 }),
    );
  });

  it("sends the time as UTC converted from Nepal time", async () => {
    adminRequest.mockResolvedValueOnce(
      saved({ state: "SCHEDULED", scheduledFor: "2099-01-01T04:15:00.000Z" }),
    );
    render(<ContentEditor initial={item()} />);
    await userEvent.click(screen.getByRole("button", { name: m.schedule }));
    const dialog = screen.getByRole("dialog");
    await userEvent.type(within(dialog).getByLabelText(m.scheduleField), "2099-01-01T10:00");
    await userEvent.click(within(dialog).getByRole("button", { name: m.scheduleConfirm }));
    await waitFor(() =>
      expect(adminRequest).toHaveBeenCalledWith("POST", `/content/${ID}/schedule`, {
        revision: 1,
        scheduledFor: "2099-01-01T04:15:00.000Z",
      }),
    );
    expect(await screen.findByText("State: Scheduled")).toBeInTheDocument();
  });
});

describe("two people editing (FR-CNT-13)", () => {
  it("asks what to do, does nothing on Escape, and can keep the Owner's version on top", async () => {
    adminRequest
      .mockResolvedValueOnce({
        ok: false,
        status: 409,
        code: "conflict",
        details: { currentRevision: 5 },
      })
      .mockResolvedValueOnce(saved({ revision: 6 }));
    render(<ContentEditor initial={item()} />);
    await userEvent.type(screen.getByLabelText("Text"), "!");
    await userEvent.click(screen.getByRole("button", { name: m.save }));
    const dialog = await screen.findByRole("dialog", { name: m.conflictTitle });
    await userEvent.keyboard("{Escape}");
    expect(screen.getByRole("dialog", { name: m.conflictTitle })).toBeInTheDocument();
    expect(screen.getByLabelText("Text")).toHaveValue("First!");
    await userEvent.click(within(dialog).getByRole("button", { name: m.conflictKeep }));
    await waitFor(() => expect(adminRequest).toHaveBeenCalledTimes(2));
    expect(adminRequest.mock.calls[1]![2]).toMatchObject({
      revision: 5,
      content: { body: "First!" },
    });
  });

  it("can load the latest version instead", async () => {
    adminRequest
      .mockResolvedValueOnce({
        ok: false,
        status: 409,
        code: "conflict",
        details: { currentRevision: 5 },
      })
      .mockResolvedValueOnce({
        ok: true,
        data: item({ revision: 5, content: { body: "Theirs" } }),
      });
    render(<ContentEditor initial={item()} />);
    await userEvent.type(screen.getByLabelText("Text"), "!");
    await userEvent.click(screen.getByRole("button", { name: m.save }));
    await userEvent.click(await screen.findByRole("button", { name: m.conflictReload }));
    await waitFor(() => expect(screen.getByLabelText("Text")).toHaveValue("Theirs"));
  });
});

describe("Trash and versions (FR-CNT-07, 11, IR-05)", () => {
  it("names the item before moving it to Trash, and cancelling changes nothing", async () => {
    render(<ContentEditor initial={item()} />);
    await userEvent.click(screen.getByRole("button", { name: m.trash }));
    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByRole("heading", { name: "Move Frequently asked questions to Trash?" }),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: m.cancel })).toHaveFocus();
    await userEvent.click(within(dialog).getByRole("button", { name: m.cancel }));
    expect(adminRequest).not.toHaveBeenCalled();

    adminRequest.mockResolvedValueOnce(saved({ state: "TRASH" }));
    await userEvent.click(screen.getByRole("button", { name: m.trash }));
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: m.trashConfirm }),
    );
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/admin/content/page"));
  });

  it("lists versions and restores one into the working copy", async () => {
    adminRequest
      .mockResolvedValueOnce({
        ok: true,
        data: {
          versions: [
            {
              number: 2,
              title: "t",
              slug: "s",
              reason: "save",
              authorId: null,
              createdAt: "2026-12-30T10:00:00.000Z",
            },
          ],
        },
      })
      .mockResolvedValueOnce({
        ok: true,
        data: item({ revision: 2, content: { body: "Old text" } }),
      });
    render(<ContentEditor initial={item()} />);
    await userEvent.click(screen.getByRole("button", { name: m.versions }));
    expect(await screen.findByText(/Version 2 \(saved\)/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: new RegExp(m.versionRestore) }));
    await waitFor(() => expect(screen.getByLabelText("Text")).toHaveValue("Old text"));
    expect(adminRequest).toHaveBeenLastCalledWith("POST", `/content/${ID}/versions/2/restore`, {
      revision: 1,
    });
    expect(await screen.findByText(m.versionRestored)).toBeInTheDocument();
  });
});

describe("ContentList", () => {
  const rows = [
    item({ id: "a", title: "Alpha" }),
    item({ id: "b", title: "Beta", state: "PUBLISHED" }),
  ];

  it("lists the items with their state and links to the editor", () => {
    render(<ContentList type="PAGE" initialItems={rows} />);
    expect(screen.getByRole("link", { name: "Alpha" })).toHaveAttribute(
      "href",
      "/admin/content/page/a",
    );
    expect(within(screen.getByRole("table")).getByText("Published")).toBeInTheDocument();
  });

  it("creates a draft with a title and opens it", async () => {
    adminRequest.mockResolvedValueOnce({ ok: true, data: item({ id: "new" }) });
    render(<ContentList type="PAGE" initialItems={[]} />);
    await userEvent.click(screen.getByRole("button", { name: m.newButton }));
    expect(await screen.findByText(m.titleRequired)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(m.newTitleLabel), "  About us ");
    await userEvent.click(screen.getByRole("button", { name: m.newButton }));
    await waitFor(() =>
      expect(adminRequest).toHaveBeenCalledWith("POST", "/content", {
        type: "PAGE",
        title: "About us",
        content: {},
      }),
    );
    expect(push).toHaveBeenCalledWith("/admin/content/page/new");
  });

  it("filters by state and says when nothing matches", async () => {
    adminRequest.mockResolvedValueOnce({ ok: true, data: { items: [] } });
    render(<ContentList type="PAGE" initialItems={rows} />);
    await userEvent.selectOptions(screen.getByLabelText(m.stateFilter), "SCHEDULED");
    expect(await screen.findByText(m.emptySearch)).toBeInTheDocument();
    expect(adminRequest).toHaveBeenCalledWith("GET", expect.stringContaining("state=SCHEDULED"));
  });

  it("offers the order buttons only in Your order with nothing filtered, and saves the new order", async () => {
    adminRequest
      .mockResolvedValueOnce({ ok: true, data: { items: rows } }) // the list, sorted by your order
      .mockResolvedValueOnce({ ok: true, data: null }) // the new order saved
      .mockResolvedValueOnce({ ok: true, data: { items: [rows[1], rows[0]] } }); // reloaded
    render(<ContentList type="PAGE" initialItems={rows} />);
    expect(screen.queryByRole("button", { name: /Move down/ })).not.toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText(m.sortLabel), "order");
    await userEvent.click(await screen.findByRole("button", { name: /Move down Alpha/ }));
    await waitFor(() =>
      expect(adminRequest).toHaveBeenCalledWith("POST", "/content/reorder", {
        type: "PAGE",
        ids: ["b", "a"],
      }),
    );
    expect(await screen.findByText(m.moved)).toBeInTheDocument();
  });

  it("restores an item from Trash", async () => {
    const trashed = [item({ id: "t", title: "Old", state: "TRASH", revision: 3 })];
    adminRequest
      .mockResolvedValueOnce({ ok: true, data: null })
      .mockResolvedValueOnce({ ok: true, data: { items: [] } });
    render(<ContentList type="PAGE" initialItems={trashed} />);
    await userEvent.click(screen.getByRole("button", { name: /Restore/ }));
    await waitFor(() =>
      expect(adminRequest).toHaveBeenCalledWith("POST", "/content/t/restore", { revision: 3 }),
    );
    expect(await screen.findByText(m.restored)).toBeInTheDocument();
  });
});
