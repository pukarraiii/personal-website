import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SETTING_DEFAULTS } from "@app/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ContactForm } from "../src/components/admin/settings/contact-form";
import { LocaleForm } from "../src/components/admin/settings/locale-form";
import { SiteForm } from "../src/components/admin/settings/site-form";
import { ThemeForm } from "../src/components/admin/settings/theme-form";
import { messages } from "../src/lib/i18n/messages";

const adminRequest = vi.fn();
vi.mock("../src/lib/api/admin-client", () => ({
  adminRequest: (...a: unknown[]) => adminRequest(...a),
}));

const m = messages.settings;
const saveButton = () => screen.getByRole("button", { name: m.save });

beforeEach(() => {
  vi.clearAllMocks();
  adminRequest.mockImplementation(async (_method: string, _path: string, body: unknown) => ({
    ok: true,
    data: { value: body, warnings: [] },
  }));
});

describe("SiteForm", () => {
  it("names the problem when the name is empty and does not call the API", async () => {
    render(<SiteForm initial={{ name: "" }} />);
    await userEvent.click(saveButton());
    expect(await screen.findByText(m.errors.nameRequired)).toBeInTheDocument();
    expect(adminRequest).not.toHaveBeenCalled();
  });

  it("saves the trimmed name and says so", async () => {
    render(<SiteForm initial={SETTING_DEFAULTS.site} />);
    const field = screen.getByLabelText(m.site.name);
    await userEvent.clear(field);
    await userEvent.type(field, "  Studio Pukar ");
    await userEvent.click(saveButton());
    await waitFor(() =>
      expect(adminRequest).toHaveBeenCalledWith("PUT", "/settings/site", { name: "Studio Pukar" }),
    );
    expect(await screen.findByText(m.saved)).toBeInTheDocument();
    await userEvent.type(field, "x");
    expect(screen.queryByText(m.saved)).not.toBeInTheDocument();
  });

  it("keeps what was typed and says why when there is no answer or no access", async () => {
    adminRequest.mockResolvedValueOnce({ ok: false, status: 0 });
    render(<SiteForm initial={SETTING_DEFAULTS.site} />);
    const field = screen.getByLabelText(m.site.name);
    await userEvent.clear(field);
    await userEvent.type(field, "Typed name");
    await userEvent.click(saveButton());
    expect(await screen.findByRole("alert")).toHaveTextContent(messages.problems.network.title);
    expect(field).toHaveValue("Typed name");

    adminRequest.mockResolvedValueOnce({ ok: false, status: 403 });
    await userEvent.click(saveButton());
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(m.forbidden.title));
    expect(screen.queryByText(m.saved)).not.toBeInTheDocument();
  });
});

describe("ThemeForm (FR-SET-07)", () => {
  const colours = (accent: string, background: string, text: string) => ({
    ...SETTING_DEFAULTS.theme,
    accent,
    background,
    text,
  });

  it("starts with no colours and no warning", () => {
    render(<ThemeForm initial={SETTING_DEFAULTS.theme} />);
    expect(screen.getByLabelText(m.theme.accent)).toHaveValue("");
    expect(screen.queryByText(m.theme.warningTitle)).not.toBeInTheDocument();
  });

  it("warns as you type when text is hard to read on the background, and clears when fixed", async () => {
    render(<ThemeForm initial={colours("", "", "")} />);
    await userEvent.type(screen.getByLabelText(m.theme.background), "#ffffff");
    await userEvent.type(screen.getByLabelText(m.theme.text), "#777777");
    expect(await screen.findByText(m.theme.warningTitle)).toBeInTheDocument();
    expect(
      screen.getByText(/Text on the background has a contrast of 4\.48:1/),
    ).toBeInTheDocument();

    const text = screen.getByLabelText(m.theme.text);
    await userEvent.clear(text);
    await userEvent.type(text, "#1b1e21");
    await waitFor(() => expect(screen.queryByText(m.theme.warningTitle)).not.toBeInTheDocument());
  });

  it("saves a low-contrast choice anyway: a warning never blocks", async () => {
    render(<ThemeForm initial={colours("", "#ffffff", "#777777")} />);
    await userEvent.click(saveButton());
    await waitFor(() =>
      expect(adminRequest).toHaveBeenCalledWith("PUT", "/settings/theme", {
        accent: null,
        background: "#ffffff",
        text: "#777777",
        fontId: "inter",
      }),
    );
  });

  it("refuses a colour that is not six hex digits", async () => {
    render(<ThemeForm initial={SETTING_DEFAULTS.theme} />);
    await userEvent.type(screen.getByLabelText(m.theme.accent), "blue");
    await userEvent.click(saveButton());
    expect(await screen.findByText(m.errors.colour)).toBeInTheDocument();
    expect(adminRequest).not.toHaveBeenCalled();
  });

  it("offers the typefaces of the theme", async () => {
    render(<ThemeForm initial={SETTING_DEFAULTS.theme} />);
    const select = screen.getByLabelText(m.theme.font);
    expect(
      within(select)
        .getAllByRole("option")
        .map((o) => o.textContent),
    ).toEqual(["Inter", "System fonts"]);
    await userEvent.selectOptions(select, "system");
    await userEvent.click(saveButton());
    await waitFor(() =>
      expect(adminRequest).toHaveBeenCalledWith(
        "PUT",
        "/settings/theme",
        expect.objectContaining({ fontId: "system" }),
      ),
    );
  });
});

describe("ContactForm (FR-SET-02)", () => {
  it("adds and removes links, and refuses a link that is not https", async () => {
    render(<ContactForm initial={SETTING_DEFAULTS.contact} />);
    expect(screen.getByText(m.contact.none)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: m.contact.add }));
    await userEvent.type(screen.getByLabelText(`${m.contact.linkLabel} 1`), "Site");
    await userEvent.type(screen.getByLabelText(`${m.contact.linkUrl} 1`), "http://plain.example");
    await userEvent.click(saveButton());
    expect(await screen.findByText(m.errors.httpsOnly)).toBeInTheDocument();
    expect(adminRequest).not.toHaveBeenCalled();

    const url = screen.getByLabelText(`${m.contact.linkUrl} 1`);
    await userEvent.clear(url);
    await userEvent.type(url, "https://site.example");
    await userEvent.click(saveButton());
    await waitFor(() =>
      expect(adminRequest).toHaveBeenCalledWith("PUT", "/settings/contact", {
        email: null,
        phone: null,
        location: null,
        social: [{ label: "Site", url: "https://site.example" }],
      }),
    );

    await userEvent.click(screen.getByRole("button", { name: "Remove link 1" }));
    expect(screen.getByText(m.contact.none)).toBeInTheDocument();
  });

  it("names a bad e-mail address or phone number, and sends blanks as not set", async () => {
    render(<ContactForm initial={SETTING_DEFAULTS.contact} />);
    await userEvent.type(screen.getByLabelText(m.contact.email), "nope");
    await userEvent.type(screen.getByLabelText(m.contact.phone), "call me");
    await userEvent.click(saveButton());
    expect(await screen.findByText(m.errors.email)).toBeInTheDocument();
    expect(screen.getByText(m.errors.phone)).toBeInTheDocument();
    expect(adminRequest).not.toHaveBeenCalled();
  });

  it("stops offering new links at ten", async () => {
    const social = Array.from({ length: 10 }, (_, i) => ({
      label: `L${i}`,
      url: "https://x.example",
    }));
    render(<ContactForm initial={{ ...SETTING_DEFAULTS.contact, social }} />);
    expect(screen.getByRole("button", { name: m.contact.add })).toBeDisabled();
  });
});

describe("LocaleForm (FR-SET-06)", () => {
  it("saves the chosen working days", async () => {
    render(<LocaleForm initial={SETTING_DEFAULTS.locale} />);
    await userEvent.click(screen.getByLabelText("Saturday"));
    await userEvent.click(screen.getByLabelText("Sunday"));
    await userEvent.click(saveButton());
    await waitFor(() =>
      expect(adminRequest).toHaveBeenCalledWith("PUT", "/settings/locale", {
        timeZone: "Asia/Kathmandu",
        workingDays: ["MON", "TUE", "WED", "THU", "FRI", "SAT"],
        maintenanceMode: false,
      }),
    );
  });

  it("allows no working days at all", async () => {
    render(<LocaleForm initial={{ ...SETTING_DEFAULTS.locale, workingDays: ["MON"] }} />);
    await userEvent.click(screen.getByLabelText("Monday"));
    await userEvent.click(saveButton());
    await waitFor(() => expect(adminRequest).toHaveBeenCalled());
    expect(adminRequest.mock.calls[0]?.[2]).toMatchObject({ workingDays: [] });
  });

  it("says what maintenance mode does, as soon as it is ticked", async () => {
    render(<LocaleForm initial={SETTING_DEFAULTS.locale} />);
    expect(screen.queryByText(m.locale.maintenanceOn)).not.toBeInTheDocument();
    await userEvent.click(screen.getByLabelText(m.locale.maintenance));
    expect(await screen.findByText(m.locale.maintenanceOn)).toBeInTheDocument();
  });

  it("refuses a time zone that does not exist", async () => {
    render(<LocaleForm initial={SETTING_DEFAULTS.locale} />);
    const zone = screen.getByLabelText(m.locale.timeZone);
    await userEvent.clear(zone);
    await userEvent.type(zone, "Mars/Olympus");
    await userEvent.click(saveButton());
    expect(await screen.findByText(m.errors.timeZone)).toBeInTheDocument();
    expect(adminRequest).not.toHaveBeenCalled();
  });
});
