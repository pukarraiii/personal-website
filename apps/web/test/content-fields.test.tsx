import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ServiceFields } from "../src/components/admin/content/fields/service-fields";
import { TestimonialFields } from "../src/components/admin/content/fields/testimonial-fields";
import { messages } from "../src/lib/i18n/messages";

const adminRequest = vi.fn();
vi.mock("../src/lib/api/admin-client", () => ({
  adminRequest: (...a: unknown[]) => adminRequest(...a),
}));
// The rich-text editor is covered in the browser tests.
vi.mock("../src/components/admin/content/rich-text-editor", () => ({
  RichTextEditor: ({ label }: { label: string }) => <div aria-label={label} role="textbox" />,
}));

const s = messages.content.service;
const t = messages.content.testimonial;

const ITEM = { id: "item-1", title: "Item", system: false, type: "SERVICE" as const, slug: "item" };

/** Holds the content like the editor does, and exposes the latest value. */
function Harness({
  Fields,
  start = {},
  saveNow = vi.fn(async () => {}),
  seen,
}: {
  Fields: typeof ServiceFields;
  start?: Record<string, unknown>;
  saveNow?: (c: Record<string, unknown>) => Promise<void>;
  seen: { current: Record<string, unknown> };
}) {
  const [content, setContent] = useState(start);
  seen.current = content;
  return (
    <Fields content={content} errors={{}} saveNow={saveNow} item={ITEM} onChange={setContent} />
  );
}

beforeEach(() => {
  adminRequest.mockReset();
  adminRequest.mockResolvedValue({ ok: true, data: { items: [] } });
});

describe("ServiceFields", () => {
  it("keeps the price empty until there is a valid amount, and uses NPR by default (FR-SVC-05, 06)", async () => {
    const seen = { current: {} as Record<string, unknown> };
    render(<Harness Fields={ServiceFields} seen={seen} />);
    expect(screen.queryByLabelText(s.secondAmount)).not.toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(s.amount), "5000");
    expect(seen.current["price"]).toEqual({ amount: 5000, currency: "NPR" });
    expect(await screen.findByLabelText(s.secondAmount)).toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText(s.amount));
    expect(seen.current["price"]).toBeNull();
    expect(screen.queryByLabelText(s.secondAmount)).not.toBeInTheDocument();
  });

  it("does not store a price that is zero or has a bad currency, and says why", async () => {
    const seen = { current: {} as Record<string, unknown> };
    render(<Harness Fields={ServiceFields} seen={seen} />);
    await userEvent.type(screen.getByLabelText(s.amount), "0");
    expect(await screen.findByText(s.errAmount)).toBeInTheDocument();
    expect(seen.current["price"]).toBeUndefined();
    await userEvent.clear(screen.getByLabelText(s.amount));
    await userEvent.type(screen.getByLabelText(s.amount), "100");
    await userEvent.clear(screen.getByLabelText(s.currency));
    await userEvent.type(screen.getByLabelText(s.currency), "R");
    expect(await screen.findByText(s.errCurrency)).toBeInTheDocument();
  });

  it("builds outcomes one by one, with buttons that name the item (keyboard friendly)", async () => {
    const seen = { current: {} as Record<string, unknown> };
    render(<Harness Fields={ServiceFields} seen={seen} />);
    const add = screen.getByRole("button", {
      name: `${messages.content.list.add} ${s.outcomeItem}`,
    });
    await userEvent.click(add);
    await userEvent.click(add);
    await userEvent.type(screen.getByLabelText(`${s.outcomeItem} 1`), "Clear brand");
    await userEvent.type(screen.getByLabelText(`${s.outcomeItem} 2`), "More enquiries");
    expect(seen.current["outcomes"]).toEqual(["Clear brand", "More enquiries"]);
    await userEvent.click(
      screen.getByRole("button", { name: `${messages.content.list.moveUp} ${s.outcomeItem} 2` }),
    );
    expect(seen.current["outcomes"]).toEqual(["More enquiries", "Clear brand"]);
    await userEvent.click(
      screen.getByRole("button", { name: `${messages.content.list.remove} ${s.outcomeItem} 1` }),
    );
    expect(seen.current["outcomes"]).toEqual(["Clear brand"]);
  });

  it("adds steps and questions as pairs", async () => {
    const seen = { current: {} as Record<string, unknown> };
    render(<Harness Fields={ServiceFields} seen={seen} />);
    await userEvent.click(
      screen.getByRole("button", { name: `${messages.content.list.add} ${s.faqItem}` }),
    );
    await userEvent.type(screen.getByLabelText(`${s.question} 1`), "How long?");
    await userEvent.type(screen.getByLabelText(`${s.answer} 1`), "Two weeks.");
    expect(seen.current["faqs"]).toEqual([{ question: "How long?", answer: "Two weeks." }]);
  });

  it("toggles audience tags and the featured flag", async () => {
    const seen = { current: {} as Record<string, unknown> };
    render(<Harness Fields={ServiceFields} seen={seen} />);
    await userEvent.click(screen.getByLabelText(s.audiences["SME"]!));
    await userEvent.click(screen.getByLabelText(s.audiences["ORGANISATION"]!));
    await userEvent.click(screen.getByLabelText(s.audiences["SME"]!));
    expect(seen.current["audience"]).toEqual(["ORGANISATION"]);
    await userEvent.click(screen.getByLabelText(s.featured));
    expect(seen.current["featured"]).toBe(true);
  });

  it("links related projects from the ones that exist", async () => {
    adminRequest.mockImplementation(async (_m: string, path: string) => ({
      ok: true,
      data: {
        items: path.includes("type=PROJECT")
          ? [{ id: "p1", title: "Logo", state: "PUBLISHED" }]
          : [],
      },
    }));
    const seen = { current: {} as Record<string, unknown> };
    render(<Harness Fields={ServiceFields} seen={seen} />);
    const box = await screen.findByLabelText(/Logo/);
    await userEvent.click(box);
    expect(seen.current["relatedProjectIds"]).toEqual(["p1"]);
    expect(screen.getAllByText(s.relatedNone).length).toBeGreaterThan(0); // testimonials: none to choose
  });
});

describe("TestimonialFields", () => {
  const start = { quotation: "Great work.", permission: true, permissionDate: "2026-12-01" };

  it("counts the quotation against the 500-character limit", async () => {
    const seen = { current: {} as Record<string, unknown> };
    render(<Harness Fields={TestimonialFields} seen={seen} start={{ quotation: "abc" }} />);
    expect(screen.getByText("3 of 500 characters")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(t.quotation), "de");
    expect(screen.getByText("5 of 500 characters")).toBeInTheDocument();
  });

  it("records permission with its date and a private note", async () => {
    const seen = { current: {} as Record<string, unknown> };
    render(<Harness Fields={TestimonialFields} seen={seen} />);
    expect(screen.queryByRole("button", { name: t.withdraw })).not.toBeInTheDocument();
    await userEvent.click(screen.getByLabelText(t.permission));
    await userEvent.type(screen.getByLabelText(t.permissionNote), "By e-mail");
    expect(seen.current).toMatchObject({ permission: true, permissionNote: "By e-mail" });
    expect(screen.getByLabelText(t.permissionDate)).toHaveAttribute("max");
  });

  it("asks before recording a withdrawal, and cancelling changes nothing", async () => {
    const saveNow = vi.fn(async () => {});
    const seen = { current: {} as Record<string, unknown> };
    render(<Harness Fields={TestimonialFields} seen={seen} start={start} saveNow={saveNow} />);
    await userEvent.click(screen.getByRole("button", { name: t.withdraw }));
    const dialog = screen.getByRole("dialog", { name: t.withdrawTitle });
    expect(within(dialog).getByRole("button", { name: messages.content.cancel })).toHaveFocus();
    await userEvent.click(within(dialog).getByRole("button", { name: messages.content.cancel }));
    expect(saveNow).not.toHaveBeenCalled();
    expect(seen.current["permission"]).toBe(true);
  });

  it("saves the withdrawal at once: permission off and the date it happened", async () => {
    const saveNow = vi.fn(async (_content: Record<string, unknown>) => {});
    const seen = { current: {} as Record<string, unknown> };
    render(<Harness Fields={TestimonialFields} seen={seen} start={start} saveNow={saveNow} />);
    await userEvent.click(screen.getByRole("button", { name: t.withdraw }));
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: t.withdrawConfirm }),
    );
    await waitFor(() => expect(saveNow).toHaveBeenCalledTimes(1));
    expect(saveNow.mock.calls[0]![0]).toMatchObject({
      quotation: "Great work.",
      permission: false,
      permissionWithdrawnOn: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    });
  });

  it("has no star rating or generated text anywhere (FR-TSM-05, FR-TST-05)", () => {
    const seen = { current: {} as Record<string, unknown> };
    render(<Harness Fields={TestimonialFields} seen={seen} />);
    expect(screen.queryByText(/rating|stars?|suggest|generate/i)).not.toBeInTheDocument();
  });
});
