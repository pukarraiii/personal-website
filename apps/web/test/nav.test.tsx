import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NavDrawer } from "../src/components/admin/nav-drawer";
import { NavLinks } from "../src/components/admin/side-nav";
import { messages } from "../src/lib/i18n/messages";

let pathname = "/admin";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn(), push: vi.fn() }),
  usePathname: () => pathname,
}));

const m = messages.nav;
beforeEach(() => {
  pathname = "/admin";
});

describe("NavLinks", () => {
  it("lists only the pages that exist, with the current one marked", () => {
    pathname = "/admin/settings";
    render(<NavLinks />);
    const links = screen.getAllByRole("link").map((link) => link.textContent);
    expect(links).toEqual([
      m.overview,
      m.home,
      m.profile,
      m.projects,
      m.services,
      m.testimonials,
      m.pages,
      m.menus,
      m.redirects,
      m.taxonomy,
      m.mediaLibrary,
      m.generalSettings,
      m.accountSettings,
      m.auditLog,
    ]);
    expect(screen.getByRole("link", { name: m.generalSettings })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: m.overview })).not.toHaveAttribute("aria-current");
  });

  it("marks Overview only on its own page, not on every Dashboard page", () => {
    pathname = "/admin";
    render(<NavLinks />);
    expect(screen.getByRole("link", { name: m.overview })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: m.auditLog })).not.toHaveAttribute("aria-current");
  });

  it("groups the links under plain headings", () => {
    render(<NavLinks />);
    expect(screen.getByText(m.settingsGroup)).toBeInTheDocument();
    expect(screen.getByText(m.recordsGroup)).toBeInTheDocument();
  });
});

describe("NavDrawer", () => {
  it("starts on Close, keeps Tab inside, and closes with Escape", async () => {
    const onClose = vi.fn();
    render(<NavDrawer onClose={onClose} />);
    const close = screen.getByRole("button", { name: m.close });
    expect(close).toHaveFocus();

    // Tab around the whole drawer and back to Close: focus never leaves it.
    const stops = screen.getAllByRole("link").length + 1;
    for (let i = 0; i < stops; i += 1) await userEvent.tab();
    expect(close).toHaveFocus();
    await userEvent.tab({ shift: true });
    expect(screen.getByRole("link", { name: m.auditLog })).toHaveFocus();

    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("is a named navigation, closes on a link, and on a click outside", async () => {
    const onClose = vi.fn();
    const { container } = render(<NavDrawer onClose={onClose} />);
    expect(screen.getByRole("navigation", { name: m.drawerLabel })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("link", { name: m.accountSettings }));
    expect(onClose).toHaveBeenCalledTimes(1);
    await userEvent.click(container.querySelector(".tp-drawer-scrim")!);
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
