import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SeoFields, seoWarnings } from "../src/components/admin/content/fields/seo-fields";
import { RedirectManager } from "../src/components/admin/redirects/redirect-manager";
import { messages } from "../src/lib/i18n/messages";

const adminRequest = vi.fn();
vi.mock("../src/lib/api/admin-client", () => ({
  adminRequest: (...a: unknown[]) => adminRequest(...a),
}));

const s = messages.content.seo;
const t = messages.content.redirects;
const ok = (data: unknown) => ({ ok: true, data });

beforeEach(() => {
  adminRequest.mockReset();
  adminRequest.mockResolvedValue(ok({ items: [] }));
});

describe("seoWarnings (FR-SEO-02)", () => {
  it("warns of a missing description and a missing sharing picture, and nothing else", () => {
    expect(seoWarnings(undefined, { title: "Brand design", description: "" })).toEqual([
      "description_missing",
      "image_missing",
    ]);
  });
  it("uses the default when the field is empty, and warns when a default is too long", () => {
    const warnings = seoWarnings(
      { image: { mediaId: "m" } },
      { title: "x".repeat(71), description: "y".repeat(161) },
    );
    expect(warnings).toEqual(["title_long", "description_long"]);
  });
  it("says so when the page is left out of search results (FR-SEO-03)", () => {
    expect(
      seoWarnings(
        { description: "A description", image: { mediaId: "m" }, noindex: true },
        { title: "T", description: "" },
      ),
    ).toEqual(["noindex"]);
  });
});

function Harness({ seen }: { seen: { current: Record<string, unknown> } }) {
  const [content, setContent] = useState<Record<string, unknown>>({});
  seen.current = content;
  return (
    <SeoFields
      content={content}
      errors={{}}
      saveNow={async () => {}}
      onChange={setContent}
      item={{
        id: "i",
        title: "Brand design",
        system: false,
        type: "SERVICE",
        slug: "brand-design",
      }}
      defaultDescription="Logos and identities."
    />
  );
}

describe("SeoFields (FR-SEO-01..03)", () => {
  it("previews the defaults, then what the Owner types", async () => {
    const seen = { current: {} as Record<string, unknown> };
    render(<Harness seen={seen} />);
    const preview = screen.getByTestId("seo-preview");
    expect(preview).toHaveTextContent("Brand design");
    expect(preview).toHaveTextContent("/services/brand-design");
    expect(preview).toHaveTextContent("Logos and identities.");
    await userEvent.type(screen.getByLabelText(s.title), "Brand design in Kathmandu");
    expect(screen.getByTestId("seo-preview")).toHaveTextContent("Brand design in Kathmandu");
    expect((seen.current["seo"] as { title: string }).title).toBe("Brand design in Kathmandu");
  });

  it("stops typing at the limit and shows how many characters are used", async () => {
    const seen = { current: {} as Record<string, unknown> };
    render(<Harness seen={seen} />);
    expect(screen.getByLabelText(s.description)).toHaveAttribute("maxlength", "160");
    await userEvent.type(screen.getByLabelText(s.description), "Hello");
    expect(screen.getByText(/5 of 160 characters/)).toBeInTheDocument();
  });

  it("records leaving the page out of search results and announces it", async () => {
    const seen = { current: {} as Record<string, unknown> };
    render(<Harness seen={seen} />);
    await userEvent.click(screen.getByLabelText(s.noindex));
    expect((seen.current["seo"] as { noindex: boolean }).noindex).toBe(true);
    expect(screen.getByTestId("seo-warnings")).toHaveTextContent(s.warnings["noindex"]!);
  });
});

const row = { id: "r1", from: "/old", to: "/new", createdAt: "2027-01-01T00:00:00Z" };

describe("RedirectManager (FR-SEO-04)", () => {
  it("lists redirects and asks before removing one", async () => {
    adminRequest.mockResolvedValue(ok({ items: [] }));
    render(<RedirectManager initial={[row]} />);
    expect(screen.getByRole("rowheader", { name: "/old" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: `${t.remove} /old` }));
    expect(adminRequest).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: t.removeConfirm }));
    await waitFor(() =>
      expect(adminRequest).toHaveBeenCalledWith("DELETE", "/content/redirects/r1"),
    );
    expect(await screen.findByText(t.removed)).toBeInTheDocument();
  });

  it("refuses a path that does not start with a slash before asking the server", async () => {
    render(<RedirectManager initial={[]} />);
    await userEvent.type(screen.getByLabelText(t.from), "old");
    await userEvent.type(screen.getByLabelText(t.to), "/new");
    await userEvent.click(screen.getByRole("button", { name: t.add }));
    expect(await screen.findByText(t.errPath)).toBeInTheDocument();
    expect(adminRequest).not.toHaveBeenCalled();
  });

  it("shows the reason for a loop in plain words and keeps what was typed", async () => {
    adminRequest.mockResolvedValue({
      ok: false,
      status: 409,
      code: "redirect_loop",
      fieldErrors: undefined,
    });
    render(<RedirectManager initial={[]} />);
    await userEvent.type(screen.getByLabelText(t.from), "/b");
    await userEvent.type(screen.getByLabelText(t.to), "/a");
    await userEvent.click(screen.getByRole("button", { name: t.add }));
    expect(await screen.findByText(t.errors["redirect_loop"]!)).toBeInTheDocument();
    expect(screen.getByLabelText(t.from)).toHaveValue("/b");
  });

  it("names the field when the server says which one is wrong", async () => {
    adminRequest.mockResolvedValue({
      ok: false,
      status: 400,
      code: "invalid_request",
      fieldErrors: { to: ["same_address"] },
    });
    render(<RedirectManager initial={[]} />);
    await userEvent.type(screen.getByLabelText(t.from), "/x");
    await userEvent.type(screen.getByLabelText(t.to), "/x");
    await userEvent.click(screen.getByRole("button", { name: t.add }));
    expect(await screen.findByText(t.errors["same_address"]!)).toBeInTheDocument();
  });
});
