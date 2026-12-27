import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ForgotForm } from "../src/components/auth/forgot-form";
import { ResetForm } from "../src/components/auth/reset-form";
import { messages } from "../src/lib/i18n/messages";

const requestPasswordReset = vi.fn();
const resetPassword = vi.fn();
const replace = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, refresh: vi.fn() }) }));
vi.mock("../src/lib/api/auth-client", () => ({
  authClient: {
    requestPasswordReset: (...a: unknown[]) => requestPasswordReset(...a),
    resetPassword: (...a: unknown[]) => resetPassword(...a),
  },
  describeFailure: (e: { status?: number; code?: string }) => ({
    status: e?.status ?? 0,
    code: e?.code,
  }),
}));

beforeEach(() => vi.clearAllMocks());

const GOOD = "a long new passphrase";

describe("ForgotForm", () => {
  it("asks for an e-mail address and does not call the API when it is empty", async () => {
    render(<ForgotForm />);
    await userEvent.click(screen.getByRole("button", { name: messages.forgot.submit }));
    expect(await screen.findByText(new RegExp(messages.forgot.emailRequired))).toBeInTheDocument();
    expect(requestPasswordReset).not.toHaveBeenCalled();
  });

  it("gives the same answer for any address", async () => {
    requestPasswordReset.mockResolvedValue({ data: { status: true }, error: null });
    render(<ForgotForm />);
    await userEvent.type(screen.getByLabelText(messages.forgot.email), "anyone@example.com");
    await userEvent.click(screen.getByRole("button", { name: messages.forgot.submit }));
    expect(await screen.findByRole("status")).toHaveTextContent(messages.problems.resetSent.title);
    expect(requestPasswordReset).toHaveBeenCalledWith(
      expect.objectContaining({ email: "anyone@example.com" }),
    );
  });

  it("warns on too many requests and keeps the address", async () => {
    requestPasswordReset.mockResolvedValue({ data: null, error: { status: 429 } });
    render(<ForgotForm />);
    await userEvent.type(screen.getByLabelText(messages.forgot.email), "anyone@example.com");
    await userEvent.click(screen.getByRole("button", { name: messages.forgot.submit }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      messages.problems.resetTooMany.title,
    );
    expect(screen.getByLabelText(messages.forgot.email)).toHaveValue("anyone@example.com");
  });
});

describe("ResetForm", () => {
  async function fill(password: string, repeat: string) {
    await userEvent.type(screen.getByLabelText(messages.reset.password), password);
    await userEvent.type(screen.getByLabelText(messages.reset.repeat), repeat);
    await userEvent.click(screen.getByRole("button", { name: messages.reset.submit }));
  }

  it("rejects a short password and a mismatch without calling the API", async () => {
    render(<ResetForm token="t" />);
    await fill("short", "different");
    expect(await screen.findByText(messages.reset.tooShort)).toBeInTheDocument();
    expect(screen.getByText(messages.reset.mismatch)).toBeInTheDocument();
    expect(resetPassword).not.toHaveBeenCalled();
  });

  it("sends the token and goes to sign-in on success", async () => {
    resetPassword.mockResolvedValue({ data: { status: true }, error: null });
    render(<ResetForm token="abc" />);
    await fill(GOOD, GOOD);
    await vi.waitFor(() =>
      expect(replace).toHaveBeenCalledWith("/sign-in?reason=password-changed"),
    );
    expect(resetPassword).toHaveBeenCalledWith({ newPassword: GOOD, token: "abc" });
  });

  it("shows the dead-link message when the token is refused", async () => {
    resetPassword.mockResolvedValue({ data: null, error: { status: 400, code: "INVALID_TOKEN" } });
    render(<ResetForm token="abc" />);
    await fill(GOOD, GOOD);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      messages.problems.resetLinkInvalid.title,
    );
    expect(screen.getByRole("link", { name: messages.reset.requestAnother })).toBeInTheDocument();
  });

  it("clears both fields when the API refuses the password itself", async () => {
    resetPassword.mockResolvedValue({ data: null, error: { status: 400, code: "BAD_REQUEST" } });
    render(<ResetForm token="abc" />);
    await fill(GOOD, GOOD);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      messages.problems.passwordRejected.title,
    );
    expect(screen.getByLabelText(messages.reset.password)).toHaveValue("");
    expect(screen.getByLabelText(messages.reset.repeat)).toHaveValue("");
  });
});
