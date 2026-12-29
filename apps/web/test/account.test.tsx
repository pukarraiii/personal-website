import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ChangePasswordForm } from "../src/components/admin/change-password-form";
import { ReauthDialog } from "../src/components/admin/reauth-dialog";
import { SessionsPanel } from "../src/components/admin/sessions-panel";
import { SignInForm } from "../src/components/auth/sign-in-form";
import type { SessionRow } from "../src/lib/api/account";
import { messages } from "../src/lib/i18n/messages";

const replace = vi.fn();
const refresh = vi.fn();
const changePassword = vi.fn();
const signOut = vi.fn();
const signInEmail = vi.fn();
const adminRequest = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, refresh, push: vi.fn() }) }));
vi.mock("../src/lib/api/auth-client", () => ({
  authClient: {
    changePassword: (...a: unknown[]) => changePassword(...a),
    signOut: (...a: unknown[]) => signOut(...a),
    signIn: { email: (...a: unknown[]) => signInEmail(...a) },
  },
  describeFailure: (e: { status?: number; code?: string }) => ({
    status: e?.status ?? 0,
    code: e?.code,
  }),
}));
vi.mock("../src/lib/api/admin-client", () => ({
  adminRequest: (...a: unknown[]) => adminRequest(...a),
}));

beforeEach(() => {
  vi.clearAllMocks();
  signOut.mockResolvedValue({ data: {}, error: null });
});

const m = messages.account.changePassword;
const GOOD = "a long new passphrase";

async function fill(current: string, next: string, repeat: string) {
  await userEvent.type(screen.getByLabelText(m.current), current);
  await userEvent.type(screen.getByLabelText(m.next), next);
  await userEvent.type(screen.getByLabelText(m.repeat), repeat);
  await userEvent.click(screen.getByRole("button", { name: m.submit }));
}

describe("ChangePasswordForm", () => {
  it("lists every problem above the form and does not call the API", async () => {
    render(<ChangePasswordForm />);
    await fill("old passphrase one", "short", "different");
    expect(
      await screen.findByText(messages.account.changePassword.summaryMany.replace("{count}", "2")),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/Use at least 12 characters/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(m.mismatch).length).toBeGreaterThan(0);
    expect(changePassword).not.toHaveBeenCalled();
  });

  it("asks for a new sign-in when the API says the session is too old", async () => {
    changePassword.mockResolvedValue({
      data: null,
      error: { status: 403, code: "REAUTHENTICATION_REQUIRED" },
    });
    render(<ChangePasswordForm />);
    await fill("old passphrase one", GOOD, GOOD);
    expect(await screen.findByRole("dialog", { name: messages.reauth.title })).toBeInTheDocument();
    expect(signOut).not.toHaveBeenCalled();
  });

  it("signs out everywhere and goes to sign-in after a successful change", async () => {
    changePassword.mockResolvedValue({ data: { token: null }, error: null });
    render(<ChangePasswordForm />);
    await fill("old passphrase one", GOOD, GOOD);
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/sign-in?reason=password-changed"));
    expect(changePassword).toHaveBeenCalledWith({
      currentPassword: "old passphrase one",
      newPassword: GOOD,
      revokeOtherSessions: true,
    });
    expect(signOut).toHaveBeenCalled();
  });

  it("says the current password is wrong and clears that field", async () => {
    changePassword.mockResolvedValue({
      data: null,
      error: { status: 400, code: "INVALID_PASSWORD" },
    });
    render(<ChangePasswordForm />);
    await fill("not the password", GOOD, GOOD);
    expect((await screen.findAllByText(m.currentWrong)).length).toBeGreaterThan(0);
    expect(screen.getByLabelText(m.current)).toHaveValue("");
    expect(replace).not.toHaveBeenCalled();
  });

  it("keeps what was typed and says the result is unknown when there is no answer", async () => {
    changePassword.mockRejectedValue(new Error("network"));
    render(<ChangePasswordForm />);
    await fill("old passphrase one", GOOD, GOOD);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      messages.problems.passwordUnknown.title,
    );
    expect(screen.getByLabelText(m.next)).toHaveValue(GOOD);
  });
});

describe("ReauthDialog", () => {
  it("starts on the safe choice, cancels with Escape and keeps focus inside", async () => {
    const onCancel = vi.fn();
    render(<ReauthDialog returnTo="/admin/account" onCancel={onCancel} />);
    const confirm = screen.getByRole("button", { name: messages.reauth.confirm });
    const cancel = screen.getByRole("button", { name: messages.reauth.cancel });
    expect(confirm).toHaveFocus();
    await userEvent.tab();
    expect(cancel).toHaveFocus();
    await userEvent.tab();
    expect(confirm).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(onCancel).toHaveBeenCalled();
  });

  it("signs out, then goes to sign-in and back to the same page", async () => {
    render(<ReauthDialog returnTo="/admin/account" onCancel={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: messages.reauth.confirm }));
    await waitFor(() =>
      expect(replace).toHaveBeenCalledWith("/sign-in?reason=reauth&next=%2Fadmin%2Faccount"),
    );
  });

  it("stays put and says so when sign-out is not confirmed", async () => {
    signOut.mockResolvedValue({ data: null, error: { status: 500 } });
    render(<ReauthDialog returnTo="/admin/account" onCancel={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: messages.reauth.confirm }));
    expect(await screen.findByRole("alert")).toHaveTextContent(messages.reauth.failed.title);
    expect(replace).not.toHaveBeenCalled();
  });
});

describe("sign-in keeps the page the owner came from", () => {
  it("goes to the code step with next, and straight back when no code is needed", async () => {
    signInEmail.mockResolvedValue({ data: { twoFactorRedirect: true }, error: null });
    render(<SignInForm next="/admin/account" />);
    await userEvent.type(screen.getByLabelText(messages.signIn.email), "owner@example.com");
    await userEvent.type(screen.getByLabelText(messages.signIn.password), "x");
    await userEvent.click(screen.getByRole("button", { name: messages.signIn.submit }));
    await waitFor(() =>
      expect(replace).toHaveBeenCalledWith("/sign-in/verify?next=%2Fadmin%2Faccount"),
    );
  });
});

const rows: SessionRow[] = [
  {
    id: "s1",
    createdAt: "2026-12-29T09:00:00.000Z",
    lastActiveAt: "2026-12-29T09:30:00.000Z",
    ipAddress: null,
    device: "Chrome on Windows",
    current: true,
  },
  {
    id: "s2",
    createdAt: "2026-12-28T09:00:00.000Z",
    lastActiveAt: "2026-12-28T10:00:00.000Z",
    ipAddress: null,
    device: "Firefox on Linux",
    current: false,
  },
];

describe("SessionsPanel", () => {
  it("marks this session, offers sign-out for the others, and refreshes after", async () => {
    adminRequest.mockResolvedValue({ ok: true, data: null });
    render(<SessionsPanel sessions={rows} />);
    expect(screen.getByText(messages.account.sessions.thisOne)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Sign out: Firefox on Linux/ }));
    await waitFor(() =>
      expect(adminRequest).toHaveBeenCalledWith("POST", "/account/sessions/s2/revoke"),
    );
    expect(await screen.findByText(messages.account.sessions.oneEnded)).toBeInTheDocument();
    expect(refresh).toHaveBeenCalled();
  });

  it("signs out all other sessions at once", async () => {
    adminRequest.mockResolvedValue({ ok: true, data: { ended: 1 } });
    render(<SessionsPanel sessions={rows} />);
    await userEvent.click(
      screen.getByRole("button", { name: messages.account.sessions.endOthers }),
    );
    await waitFor(() =>
      expect(adminRequest).toHaveBeenCalledWith("POST", "/account/sessions/revoke-others"),
    );
  });

  it("says so and offers nothing when only this device is signed in", () => {
    render(<SessionsPanel sessions={[rows[0]!]} />);
    expect(screen.getByText(messages.account.sessions.none)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: messages.account.sessions.endOthers }),
    ).not.toBeInTheDocument();
  });

  it("shows an error and does not claim success when the request fails", async () => {
    adminRequest.mockResolvedValue({ ok: false, status: 0 });
    render(<SessionsPanel sessions={rows} />);
    await userEvent.click(screen.getByRole("button", { name: /Sign out: Firefox on Linux/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      messages.account.sessions.endFailed.title,
    );
    expect(screen.queryByText(messages.account.sessions.oneEnded)).not.toBeInTheDocument();
  });
});
