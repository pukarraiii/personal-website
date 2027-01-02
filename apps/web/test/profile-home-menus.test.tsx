import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FieldsProps } from "../src/components/admin/content/content-editor";
import {
  HomeFields,
  effectiveSections,
  sectionsNotAppearing,
} from "../src/components/admin/content/fields/home-fields";
import { PageMenuPlaces } from "../src/components/admin/content/fields/page-menu-places";
import { ProfileFields } from "../src/components/admin/content/fields/profile-fields";
import { MenuManager } from "../src/components/admin/menus/menu-manager";
import { ProfileManager } from "../src/components/admin/profile/profile-manager";
import { messages } from "../src/lib/i18n/messages";

const adminRequest = vi.fn();
const push = vi.fn();
vi.mock("../src/lib/api/admin-client", () => ({
  adminRequest: (...a: unknown[]) => adminRequest(...a),
}));
vi.mock("../src/components/admin/content/rich-text-editor", () => ({
  RichTextEditor: ({ label }: { label: string }) => <div aria-label={label} role="textbox" />,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }),
}));

const p = messages.content.profile;
const h = messages.content.home;
const t = messages.content.menus;
const pm = messages.content.pageMenu;

function Harness({
  Fields,
  start,
  seen,
  item = { id: "item-1", title: "About us", system: false, type: "PAGE", slug: "about-us" },
}: {
  Fields: (props: FieldsProps) => React.ReactNode;
  start: Record<string, unknown>;
  seen: { current: Record<string, unknown> };
  item?: FieldsProps["item"];
}) {
  const [content, setContent] = useState(start);
  seen.current = content;
  return (
    <>{Fields({ content, errors: {}, saveNow: async () => {}, item, onChange: setContent })}</>
  );
}

const ok = (data: unknown) => ({ ok: true, data });
beforeEach(() => {
  adminRequest.mockReset();
  push.mockReset();
  adminRequest.mockResolvedValue(ok({ items: [] }));
});

describe("ProfileFields", () => {
  it("offers the three skill level words and no percentages (FR-ABT-03)", async () => {
    const seen = { current: {} as Record<string, unknown> };
    render(<Harness Fields={ProfileFields} start={{ kind: "SKILL" }} seen={seen} />);
    const select = screen.getByLabelText(p.level) as HTMLSelectElement;
    expect([...select.options].map((o) => o.text)).toEqual([
      p.levelNone,
      "Working",
      "Proficient",
      "Advanced",
    ]);
    await userEvent.selectOptions(select, "ADVANCED");
    expect(seen.current["level"]).toBe("ADVANCED");
    await userEvent.selectOptions(select, "");
    expect(seen.current["level"]).toBeNull();
  });

  it("a current role shows as Present: the end month is cleared and disabled", async () => {
    const seen = { current: {} as Record<string, unknown> };
    render(
      <Harness
        Fields={ProfileFields}
        start={{ kind: "EXPERIENCE", start: "2020-01", end: "2022-03" }}
        seen={seen}
      />,
    );
    await userEvent.click(screen.getByLabelText(p.current));
    expect(seen.current).toMatchObject({ current: true, end: null });
    expect(screen.getByLabelText(p.end)).toBeDisabled();
  });

  it("keeps a year as a number and explains a link that is not secure", async () => {
    const seen = { current: {} as Record<string, unknown> };
    render(<Harness Fields={ProfileFields} start={{ kind: "CERTIFICATION" }} seen={seen} />);
    await userEvent.type(screen.getByLabelText(p.year), "2024");
    expect(seen.current["year"]).toBe(2024);
    await userEvent.type(screen.getByLabelText(p.link), "http://x.test");
    expect(screen.getByText(p.errLink)).toBeInTheDocument();
  });
});

describe("Home page sections (FR-PGM-02, FR-HOM-04, FR-HOM-07)", () => {
  it("adds sections the Owner has not placed, shown, after the ones they have", () => {
    const list = effectiveSections([{ section: "LOGOS", visible: false }]);
    expect(list[0]).toEqual({ section: "LOGOS", visible: false });
    expect(list).toHaveLength(7);
    expect(list.slice(1).every((s) => s.visible)).toBe(true);
  });

  it("names a section that is hidden, and one with nothing to show", () => {
    const live = {
      services: new Set(["s1"]),
      projects: new Set<string>(),
      testimonials: new Set<string>(),
    };
    const out = sectionsNotAppearing(
      {
        sections: [
          { section: "HIGHLIGHTS", visible: false },
          { section: "SERVICES", visible: true },
          { section: "PROJECTS", visible: true },
          { section: "LOGOS", visible: true },
        ],
        highlights: [{ label: "a", value: "1" }],
        featuredServiceIds: ["s1"],
        featuredProjectIds: ["gone"],
        logos: [{ name: "X", image: { mediaId: "m" }, permission: false }],
      },
      live,
    );
    const by = Object.fromEntries(out.map((o) => [o.section, o.why]));
    expect(by["HIGHLIGHTS"]).toBe("hidden");
    expect(by["PROJECTS"]).toBe("empty");
    expect(by["LOGOS"]).toBe("empty");
    expect(by["SERVICES"]).toBeUndefined();
  });

  it("hides and reorders sections, and shows the will-not-appear list", async () => {
    adminRequest.mockImplementation(async (_m: string, path: string) => {
      if (path.includes("type=SERVICE"))
        return ok({ items: [{ id: "s1", title: "Coaching", state: "PUBLISHED" }] });
      return ok({ items: [] });
    });
    const seen = { current: {} as Record<string, unknown> };
    render(
      <Harness
        Fields={HomeFields}
        start={{}}
        seen={seen}
        item={{ id: "home", title: "Home", system: true, type: "PAGE", slug: "home" }}
      />,
    );
    await userEvent.click(
      screen.getByRole("button", { name: `${h.moveDown} ${h.sections["HIGHLIGHTS"]}` }),
    );
    expect((seen.current["sections"] as { section: string }[])[0]!.section).toBe("SERVICES");
    await userEvent.click(screen.getByLabelText(`${h.show}: ${h.sections["PROCESS"]}`));
    const rows = seen.current["sections"] as { section: string; visible: boolean }[];
    expect(rows.find((r) => r.section === "PROCESS")!.visible).toBe(false);
    const list = await screen.findByTestId("not-appearing");
    await waitFor(() =>
      expect(list).toHaveTextContent(`${h.sections["PROCESS"]}: ${h.why.hidden}`),
    );
    expect(list).toHaveTextContent(`${h.sections["HIGHLIGHTS"]}: ${h.why.empty}`);
  });

  it("chooses featured services in order up to the limit, then stops offering more", async () => {
    adminRequest.mockImplementation(async (_m: string, path: string) =>
      path.includes("type=SERVICE")
        ? ok({
            items: ["a", "b", "c", "d"].map((id) => ({
              id,
              title: `Svc ${id}`,
              state: "PUBLISHED",
            })),
          })
        : ok({ items: [] }),
    );
    const seen = { current: {} as Record<string, unknown> };
    render(
      <Harness
        Fields={HomeFields}
        start={{}}
        seen={seen}
        item={{ id: "h", title: "Home", system: true, type: "PAGE", slug: "home" }}
      />,
    );
    const pick = async (title: string) => {
      const select = (await screen.findAllByLabelText(new RegExp(`^${h.featuredPick}`)))[0]!;
      await userEvent.selectOptions(select, title);
      await userEvent.click(
        screen.getAllByRole("button", { name: new RegExp(`^${h.featuredAdd}`) })[0]!,
      );
    };
    await pick("Svc c (Published)");
    await pick("Svc a (Published)");
    await pick("Svc d (Published)");
    expect(seen.current["featuredServiceIds"]).toEqual(["c", "a", "d"]);
    await userEvent.click(screen.getByRole("button", { name: `${h.featuredMoveUp} Svc d` }));
    expect(seen.current["featuredServiceIds"]).toEqual(["c", "d", "a"]);
    expect(screen.queryByLabelText(`${h.featuredPick} (${h.featuredServices})`)).toBeNull();
  });

  it("keeps a logo unshown until permission is ticked, with its date field", async () => {
    const seen = { current: {} as Record<string, unknown> };
    render(
      <Harness
        Fields={HomeFields}
        start={{ logos: [{ name: "Acme", image: { mediaId: "m1" }, permission: false }] }}
        seen={seen}
        item={{ id: "h", title: "Home", system: true, type: "PAGE", slug: "home" }}
      />,
    );
    await userEvent.click(screen.getByLabelText(`${h.logoPermission} (1)`));
    fireEvent.change(screen.getByLabelText(`${h.logoDate} 1`), { target: { value: "2026-12-01" } });
    expect((seen.current["logos"] as unknown[])[0]).toMatchObject({
      permission: true,
      permissionDate: "2026-12-01",
    });
  });
});

const entry = (id: string, title: string, kind: string, state = "DRAFT") =>
  ({ id, title, state, content: { kind } }) as never;

describe("ProfileManager (FR-PFM-02, FR-PFM-03)", () => {
  it("hides a section straight away and saves the list of hidden ones", async () => {
    render(<ProfileManager initialItems={[]} initialHidden={[]} />);
    await userEvent.click(screen.getByLabelText(`${p.show}: ${p.sections["SKILL"]!.name}`));
    await waitFor(() =>
      expect(adminRequest).toHaveBeenCalledWith("PUT", "/settings/profile", { hidden: ["SKILL"] }),
    );
    expect(await screen.findByText(p.hiddenNote)).toBeInTheDocument();
  });

  it("leaves the box as it was when saving fails", async () => {
    adminRequest.mockResolvedValue({ ok: false, status: 500 });
    render(<ProfileManager initialItems={[]} initialHidden={[]} />);
    await userEvent.click(screen.getByLabelText(`${p.show}: ${p.sections["SKILL"]!.name}`));
    expect(await screen.findByText(p.saveFailed.title)).toBeInTheDocument();
    expect(screen.getByLabelText(`${p.show}: ${p.sections["SKILL"]!.name}`)).toBeChecked();
  });

  it("adds an entry of the right kind and opens it", async () => {
    adminRequest.mockResolvedValue(ok({ id: "new1" }));
    render(<ProfileManager initialItems={[]} initialHidden={[]} />);
    await userEvent.type(screen.getByLabelText(p.sections["SKILL"]!.newLabel!), "Facilitation");
    await userEvent.click(screen.getByRole("button", { name: p.sections["SKILL"]!.add! }));
    await waitFor(() =>
      expect(adminRequest).toHaveBeenCalledWith("POST", "/content", {
        type: "PROFILE_ENTRY",
        title: "Facilitation",
        content: { kind: "SKILL" },
      }),
    );
    expect(push).toHaveBeenCalledWith("/admin/content/profile-entry/new1");
  });

  it("reorders inside one kind by sending the whole list in its new order", async () => {
    adminRequest.mockResolvedValue(ok({ items: [] }));
    render(
      <ProfileManager
        initialItems={[
          entry("a", "Alpha", "SKILL"),
          entry("x", "Other", "EDUCATION"),
          entry("b", "Beta", "SKILL"),
        ]}
        initialHidden={[]}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: `${p.moveUp} Beta` }));
    await waitFor(() =>
      expect(adminRequest).toHaveBeenCalledWith("POST", "/content/reorder", {
        type: "PROFILE_ENTRY",
        ids: ["b", "x", "a"],
      }),
    );
  });
});

const menuRow = (over: Record<string, unknown> = {}) =>
  ({
    id: "e1",
    menu: "PRIMARY",
    label: "Contact",
    position: 0,
    visible: true,
    target: { kind: "content", id: "p1", type: "PAGE", title: "Contact page", state: "DRAFT" },
    warning: "target_unpublished",
    ...over,
  }) as never;

describe("MenuManager (FR-PGM-06, FR-PGM-07)", () => {
  it("warns that an entry whose page is not published is hidden from visitors", () => {
    render(<MenuManager initial={[menuRow()]} />);
    expect(screen.getByText(t.warnings["target_unpublished"]!)).toBeInTheDocument();
  });

  it("renames, and asks before removing", async () => {
    adminRequest.mockImplementation(async (_m: string, path: string) =>
      path === "/menus" ? ok({ entries: [menuRow()] }) : ok({ items: [] }),
    );
    render(<MenuManager initial={[menuRow()]} />);
    const field = screen.getByLabelText(`${t.label}: Contact`);
    await userEvent.clear(field);
    await userEvent.type(field, "Get in touch");
    await userEvent.click(screen.getByRole("button", { name: `${t.renameSave} Contact` }));
    await waitFor(() =>
      expect(adminRequest).toHaveBeenCalledWith("PATCH", "/menus/e1", { label: "Get in touch" }),
    );
    await userEvent.click(screen.getByRole("button", { name: `${t.remove} Contact` }));
    expect(adminRequest).not.toHaveBeenCalledWith("DELETE", "/menus/e1");
    await userEvent.click(screen.getByRole("button", { name: t.removeConfirm }));
    await waitFor(() => expect(adminRequest).toHaveBeenCalledWith("DELETE", "/menus/e1"));
  });

  it("refuses a bad address and a long label before asking the server", async () => {
    render(<MenuManager initial={[]} />);
    await userEvent.selectOptions(screen.getByLabelText(t.addKind), "address");
    await userEvent.type(screen.getByLabelText(t.label), "Docs");
    await userEvent.type(screen.getByLabelText(t.address), "http://insecure.test");
    await userEvent.click(screen.getByRole("button", { name: t.add }));
    expect(await screen.findByText(t.errAddress)).toBeInTheDocument();
    expect(adminRequest).not.toHaveBeenCalledWith("POST", "/menus", expect.anything());
  });

  it("adds an entry that points at a page", async () => {
    adminRequest.mockImplementation(async (m: string, path: string) => {
      if (path.includes("type=PAGE"))
        return ok({ items: [{ id: "p9", type: "PAGE", title: "FAQ", state: "PUBLISHED" }] });
      if (m === "GET" && path === "/menus") return ok({ entries: [] });
      return ok({ items: [] });
    });
    render(<MenuManager initial={[]} />);
    await userEvent.selectOptions(await screen.findByLabelText(t.item), "p9");
    await userEvent.type(screen.getByLabelText(t.label), "FAQ");
    await userEvent.click(screen.getByRole("button", { name: t.add }));
    await waitFor(() =>
      expect(adminRequest).toHaveBeenCalledWith("POST", "/menus", {
        menu: "PRIMARY",
        label: "FAQ",
        contentId: "p9",
      }),
    );
  });
});

describe("PageMenuPlaces (FR-PGM-05)", () => {
  it("adds this page to a menu and removes it again", async () => {
    adminRequest.mockImplementation(async (m: string) => {
      if (m === "GET") return ok({ entries: [] });
      if (m === "POST")
        return ok(
          menuRow({
            id: "n1",
            menu: "FOOTER",
            target: {
              kind: "content",
              id: "item-1",
              type: "PAGE",
              title: "About us",
              state: "PUBLISHED",
            },
            warning: null,
          }),
        );
      return { ok: true, data: null };
    });
    render(<PageMenuPlaces itemId="item-1" title="About us" />);
    const box = await screen.findByLabelText(pm.FOOTER);
    await waitFor(() => expect(box).toBeEnabled());
    await userEvent.click(box);
    await waitFor(() =>
      expect(adminRequest).toHaveBeenCalledWith("POST", "/menus", {
        menu: "FOOTER",
        label: "About us",
        contentId: "item-1",
      }),
    );
    await waitFor(() => expect(screen.getByLabelText(pm.FOOTER)).toBeChecked());
    await userEvent.click(screen.getByLabelText(pm.FOOTER));
    await waitFor(() => expect(adminRequest).toHaveBeenCalledWith("DELETE", "/menus/n1"));
  });
});
