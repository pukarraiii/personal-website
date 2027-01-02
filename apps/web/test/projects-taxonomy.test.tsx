import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProjectFields } from "../src/components/admin/content/fields/project-fields";
import { TaxonomyManager } from "../src/components/admin/taxonomy/taxonomy-manager";
import { messages } from "../src/lib/i18n/messages";

const adminRequest = vi.fn();
vi.mock("../src/lib/api/admin-client", () => ({
  adminRequest: (...a: unknown[]) => adminRequest(...a),
}));
vi.mock("../src/components/admin/content/rich-text-editor", () => ({
  RichTextEditor: ({ label }: { label: string }) => <div aria-label={label} role="textbox" />,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const p = messages.content.project;
const x = messages.content.taxonomy;
const CAT = { id: "c1", name: "Branding", slug: "branding", projects: 2 };
const CAT2 = { id: "c2", name: "Web", slug: "web", projects: 0 };
const TAG = { id: "t1", name: "Logo", slug: "logo", projects: 1 };

function Harness({
  start = {},
  seen,
}: {
  start?: Record<string, unknown>;
  seen: { current: Record<string, unknown> };
}) {
  const [content, setContent] = useState(start);
  seen.current = content;
  return (
    <ProjectFields
      content={content}
      errors={{}}
      saveNow={async () => {}}
      item={{ id: "item-1", title: "Item", system: false, type: "PROJECT", slug: "item" }}
      onChange={setContent}
    />
  );
}

beforeEach(() => {
  adminRequest.mockReset();
  adminRequest.mockImplementation(async (_m: string, path: string) => {
    if (path.startsWith("/taxonomy/categories")) return { ok: true, data: { items: [CAT, CAT2] } };
    if (path.startsWith("/taxonomy/tags")) return { ok: true, data: { items: [TAG] } };
    if (path.startsWith("/media/"))
      return {
        ok: true,
        data: {
          item: {
            id: "m1",
            url: "https://files.test/a.png",
            originalName: "a.png",
            title: null,
            thumbUrl: null,
            kind: "IMAGE",
          },
        },
      };
    return { ok: true, data: { items: [] } };
  });
});

describe("ProjectFields", () => {
  it("chooses categories and tags from the ones that exist", async () => {
    const seen = { current: {} as Record<string, unknown> };
    render(<Harness seen={seen} />);
    await userEvent.click(await screen.findByLabelText("Branding"));
    await userEvent.click(await screen.findByLabelText("Logo"));
    expect(seen.current["categoryIds"]).toEqual(["c1"]);
    expect(seen.current["tagIds"]).toEqual(["t1"]);
    await userEvent.click(screen.getByLabelText("Branding"));
    expect(seen.current["categoryIds"]).toEqual([]);
  });

  it("adds a new category and chooses it at once", async () => {
    adminRequest.mockImplementation(async (method: string, path: string) => {
      if (method === "POST" && path === "/taxonomy/categories")
        return { ok: true, data: { id: "c3", name: "Print", slug: "print", projects: 0 } };
      if (path.startsWith("/taxonomy/categories")) return { ok: true, data: { items: [CAT] } };
      return { ok: true, data: { items: [] } };
    });
    const seen = { current: {} as Record<string, unknown> };
    render(<Harness seen={seen} />);
    await screen.findByLabelText("Branding");
    await userEvent.type(screen.getByLabelText(p.newCategory), "Print");
    await userEvent.click(
      screen.getByRole("button", { name: new RegExp(`${p.addAndChoose}.*${p.categories}`) }),
    );
    await waitFor(() => expect(seen.current["categoryIds"]).toEqual(["c3"]));
    expect(screen.getByLabelText("Print")).toBeChecked();
  });

  it("stops at 15 tags", async () => {
    const tags = Array.from({ length: 16 }, (_, i) => ({
      id: `t${i}`,
      name: `Tag ${i}`,
      slug: `tag-${i}`,
      projects: 0,
    }));
    adminRequest.mockImplementation(async (_m: string, path: string) =>
      path.startsWith("/taxonomy/tags")
        ? { ok: true, data: { items: tags } }
        : { ok: true, data: { items: [] } },
    );
    const seen = { current: {} as Record<string, unknown> };
    render(<Harness seen={seen} start={{ tagIds: tags.slice(0, 15).map((t) => t.id) }} />);
    expect(await screen.findByLabelText("Tag 15")).toBeDisabled();
    expect(screen.getByLabelText("Tag 0")).toBeEnabled();
  });

  it("keeps the client's name private unless permission is ticked, which starts off (FR-PRM-06)", async () => {
    const seen = { current: {} as Record<string, unknown> };
    render(<Harness seen={seen} />);
    expect(screen.getByLabelText(p.clientPermission)).not.toBeChecked();
    expect(screen.getByText(p.clientLead)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(p.clientName), "Acme");
    await userEvent.click(screen.getByLabelText(p.clientPermission));
    expect(seen.current).toMatchObject({ clientName: "Acme", clientPermission: true });
  });

  it("sets the focal point of a chosen cover with labelled sliders", async () => {
    const seen = { current: {} as Record<string, unknown> };
    render(<Harness seen={seen} start={{ cover: { mediaId: "m1", focalX: 0.5, focalY: 0.5 } }} />);
    const x1 = await screen.findByLabelText(p.focalX);
    const y = screen.getByLabelText(p.focalY);
    expect(x1).toHaveAttribute("aria-valuetext", "50%");
    fireEvent.change(x1, { target: { value: "70" } });
    expect((seen.current["cover"] as { focalX: number }).focalX).toBeCloseTo(0.7, 2);
    fireEvent.change(y, { target: { value: "0" } });
    expect((seen.current["cover"] as { focalY: number }).focalY).toBe(0);
    await userEvent.click(screen.getByRole("button", { name: p.coverRemove }));
    expect(seen.current["cover"]).toBeNull();
  });

  it("allows up to 20 gallery pictures, each with a caption", async () => {
    const seen = { current: {} as Record<string, unknown> };
    render(
      <Harness
        seen={seen}
        start={{
          gallery: Array.from({ length: 20 }, (_, i) => ({ mediaId: `m${i}`, caption: "" })),
        }}
      />,
    );
    expect(
      screen.getByRole("button", {
        name: new RegExp(`${messages.content.list.add} ${p.galleryItem}`),
      }),
    ).toBeDisabled();
    expect(screen.getByText(`${p.gallery} (20/20)`)).toBeInTheDocument();
  });

  it("refuses a video or link that is not a secure address", async () => {
    const seen = { current: {} as Record<string, unknown> };
    render(<Harness seen={seen} />);
    await userEvent.type(screen.getByLabelText(p.video), "http://example.com/v");
    expect(await screen.findByText(p.errUrl)).toBeInTheDocument();
  });
});

describe("TaxonomyManager", () => {
  const manager = () => render(<TaxonomyManager categories={[CAT, CAT2]} tags={[TAG]} />);

  it("lists each with the number of projects that use it", () => {
    manager();
    const table = screen.getAllByRole("table")[0]!;
    expect(within(table).getByRole("row", { name: /Branding\s+2/ })).toBeInTheDocument();
  });

  it("adds a name and refuses a duplicate in plain words", async () => {
    adminRequest.mockResolvedValueOnce({ ok: false, status: 409, code: "name_taken" });
    manager();
    const box = screen.getAllByLabelText(x.addLabel)[0]!;
    await userEvent.type(box, "Branding");
    await userEvent.click(screen.getByRole("button", { name: /^Add Categories/ }));
    expect(await screen.findByText(x.taken)).toBeInTheDocument();
  });

  it("merges into the chosen one", async () => {
    adminRequest.mockResolvedValue({ ok: true, data: { items: [CAT2] } });
    manager();
    await userEvent.click(screen.getByRole("button", { name: /Merge… Branding/ }));
    const dialog = screen.getByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: x.mergeConfirm }));
    await waitFor(() =>
      expect(adminRequest).toHaveBeenCalledWith("POST", "/taxonomy/categories/c1/merge", {
        intoId: "c2",
      }),
    );
  });

  it("will not delete something in use until there is a replacement or a clear yes (FR-PRM-08)", async () => {
    adminRequest.mockImplementation(async (_m: string, path: string) =>
      path.endsWith("/usage")
        ? {
            ok: true,
            data: { projects: [{ id: "p1", title: "Logo redesign", state: "PUBLISHED" }] },
          }
        : { ok: true, data: { items: [] } },
    );
    manager();
    await userEvent.click(screen.getByRole("button", { name: /Delete… Branding/ }));
    const dialog = await screen.findByRole("dialog", { name: "Delete Branding?" });
    expect(await within(dialog).findByText("Logo redesign")).toBeInTheDocument();
    const confirm = within(dialog).getByRole("button", { name: x.deleteConfirm });
    expect(confirm).toBeDisabled();
    await userEvent.click(within(dialog).getByLabelText(x.deleteRemoveConfirm));
    expect(confirm).toBeEnabled();
    await userEvent.selectOptions(within(dialog).getByLabelText(x.deleteReplace), "c2");
    await userEvent.click(confirm);
    await waitFor(() =>
      expect(adminRequest).toHaveBeenCalledWith("POST", "/taxonomy/categories/c1/delete", {
        replacementId: "c2",
      }),
    );
  });

  it("deletes an unused one after one confirmation", async () => {
    adminRequest.mockImplementation(async (_m: string, path: string) =>
      path.endsWith("/usage")
        ? { ok: true, data: { projects: [] } }
        : { ok: true, data: { items: [] } },
    );
    manager();
    await userEvent.click(screen.getByRole("button", { name: /Delete… Web/ }));
    const dialog = await screen.findByRole("dialog", { name: "Delete Web?" });
    expect(await within(dialog).findByText(x.deleteUnused)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: x.deleteConfirm }));
    await waitFor(() =>
      expect(adminRequest).toHaveBeenCalledWith("POST", "/taxonomy/categories/c2/delete", {}),
    );
  });
});
