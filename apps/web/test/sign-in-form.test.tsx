import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SignInForm } from "../src/components/auth/sign-in-form";
import { VerifyForm } from "../src/components/auth/verify-form";
import { messages } from "../src/lib/i18n/messages";

const signInEmail = vi.fn();
const verifyTotp = vi.fn();
const verifyBackupCode = vi.fn();

vi.mock("../src/lib/api/auth-client", () => ({
  authClient: {
    signIn: { email: (...a: unknown[]) => signInEmail(...a) },
    twoFactor: {
      verifyTotp: (...a: unknown[]) => verifyTotp(...a),
      verifyBackupCode: (...a: unknown[]) => verifyBackupCode(...a),
    },
  },
  describeFailure: (e: { status?: number }) => ({ status: e?.status ?? 0 }),
}));

beforeEach(() => vi.clearAllMocks());

describe("SignInForm", () => {
  it("names each empty field and does not call the API", async () => {
    render(<SignInForm />);
    await userEvent.click(screen.getByRole("button", { name: messages.signIn.submit }));
    expect(await screen.findByText(new RegExp(messages.signIn.emailRequired))).toBeInTheDocument();
    expect(screen.getByText(new RegExp(messages.signIn.passwordRequired))).toBeInTheDocument();
    expect(signInEmail).not.toHaveBeenCalled();
  });

  it("uses one message for a wrong e-mail or password", async () => {
    signInEmail.mockResolvedValue({ data: null, error: { status: 401 } });
    render(<SignInForm />);
    await userEvent.type(screen.getByLabelText(messages.signIn.email), "owner@example.com");
    await userEvent.type(screen.getByLabelText(messages.signIn.password), "wrong");
    await userEvent.click(screen.getByRole("button", { name: messages.signIn.submit }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      messages.problems.wrongDetails.title,
    );
  });

  it("tells the owner when too many tries were made", async () => {
    signInEmail.mockResolvedValue({ data: null, error: { status: 429 } });
    render(<SignInForm />);
    await userEvent.type(screen.getByLabelText(messages.signIn.email), "owner@example.com");
    await userEvent.type(screen.getByLabelText(messages.signIn.password), "x");
    await userEvent.click(screen.getByRole("button", { name: messages.signIn.submit }));
    expect(await screen.findByRole("status")).toHaveTextContent(messages.problems.locked.title);
  });

  it("toggles the password between hidden and shown", async () => {
    render(<SignInForm />);
    const field = screen.getByLabelText(messages.signIn.password);
    expect(field).toHaveAttribute("type", "password");
    await userEvent.click(screen.getByRole("button", { name: messages.common.showPasswordLabel }));
    expect(field).toHaveAttribute("type", "text");
  });
});

describe("VerifyForm", () => {
  it("rejects a code that is not six digits without calling the API", async () => {
    render(<VerifyForm />);
    await userEvent.type(screen.getByLabelText(messages.verify.code), "12345");
    await userEvent.click(screen.getByRole("button", { name: messages.verify.submit }));
    expect(await screen.findByText(new RegExp(messages.verify.codeInvalid))).toBeInTheDocument();
    expect(verifyTotp).not.toHaveBeenCalled();
  });

  it("sends the code without spaces", async () => {
    verifyTotp.mockResolvedValue({ data: {}, error: null });
    render(<VerifyForm />);
    await userEvent.type(screen.getByLabelText(messages.verify.code), "123 456");
    await userEvent.click(screen.getByRole("button", { name: messages.verify.submit }));
    await waitFor(() => expect(verifyTotp).toHaveBeenCalledWith({ code: "123456" }));
  });

  it("switches to a recovery code and back", async () => {
    verifyBackupCode.mockResolvedValue({ data: {}, error: null });
    render(<VerifyForm />);
    await userEvent.click(screen.getByRole("button", { name: messages.verify.useRecovery }));
    await userEvent.type(screen.getByLabelText(messages.verify.recoveryCode), "abcde-12345");
    await userEvent.click(screen.getByRole("button", { name: messages.verify.submit }));
    await waitFor(() => expect(verifyBackupCode).toHaveBeenCalledWith({ code: "abcde-12345" }));
    expect(screen.getByRole("button", { name: messages.verify.useApp })).toBeInTheDocument();
  });
});
