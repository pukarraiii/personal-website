import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SessionWatch } from "../src/components/admin/session-watch";
import { messages } from "../src/lib/i18n/messages";

const replace = vi.fn();
const refresh = vi.fn();
const adminRequest = vi.fn();
const signOut = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, refresh, push: vi.fn() }),
  usePathname: () => "/admin/account",
}));
vi.mock("../src/lib/api/admin-client", () => ({
  adminRequest: (...a: unknown[]) => adminRequest(...a),
}));
vi.mock("../src/lib/api/auth-client", () => ({
  authClient: { signOut: (...a: unknown[]) => signOut(...a) },
}));

const m = messages.session;
const MINUTE = 60_000;
// The same numbers the API sends: 30 minutes idle, warn 5 before, renew at most every 5.
const policy = { idleSeconds: 1800, warnBeforeSeconds: 300, refreshEverySeconds: 300 };

const advance = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const user = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
  vi.clearAllMocks();
  adminRequest.mockResolvedValue({ ok: true, data: {} });
  signOut.mockResolvedValue({ data: {}, error: null });
});
afterEach(() => vi.useRealTimers());

describe("SessionWatch (FR-AUT-13)", () => {
  it("stays out of the way while the session is young", async () => {
    render(<SessionWatch policy={policy} />);
    await advance(24 * MINUTE);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(adminRequest).not.toHaveBeenCalled();
  });

  it("asks 'Stay signed in?' five minutes before the idle limit, naming the time left", async () => {
    render(<SessionWatch policy={policy} />);
    await advance(25 * MINUTE + 30_000);
    const dialog = screen.getByRole("dialog", { name: m.stayTitle });
    expect(dialog).toHaveTextContent("5 minutes");
    expect(screen.getByRole("button", { name: m.stay })).toHaveFocus();
    await advance(4 * MINUTE);
    expect(dialog).toHaveTextContent("less than a minute");
  });

  it("renews the session while the Owner is active, so no question is asked", async () => {
    render(<SessionWatch policy={policy} />);
    await advance(2 * MINUTE);
    fireEvent.keyDown(window);
    await advance(4 * MINUTE); // past five minutes since the last contact
    expect(adminRequest).toHaveBeenCalledTimes(1);
    expect(adminRequest).toHaveBeenCalledWith("GET", "/account/me");

    // The clock restarted at minute 5 (the renewal): 23 quiet minutes later there is still no
    // question, and at 25 quiet minutes it is asked.
    await advance(23 * MINUTE);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await advance(2 * MINUTE);
    expect(screen.getByRole("dialog", { name: m.stayTitle })).toBeInTheDocument();
  });

  it("does not renew when nothing has happened", async () => {
    render(<SessionWatch policy={policy} />);
    await advance(20 * MINUTE);
    expect(adminRequest).not.toHaveBeenCalled();
  });

  it("'Stay signed in' renews the session and closes the question", async () => {
    render(<SessionWatch policy={policy} />);
    await advance(26 * MINUTE);
    await user().click(screen.getByRole("button", { name: m.stay }));
    expect(adminRequest).toHaveBeenCalledWith("GET", "/account/me");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("Escape is the safe choice: it stays signed in", async () => {
    render(<SessionWatch policy={policy} />);
    await advance(26 * MINUTE);
    await user().keyboard("{Escape}");
    expect(adminRequest).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("can sign out from the question, and says so only after the server has done it", async () => {
    render(<SessionWatch policy={policy} />);
    await advance(26 * MINUTE);
    await user().click(screen.getByRole("button", { name: m.signOut }));
    expect(signOut).toHaveBeenCalled();
    expect(replace).toHaveBeenCalledWith("/sign-in?reason=signed-out");

    replace.mockClear();
    signOut.mockResolvedValue({ data: null, error: { status: 500 } });
    render(<SessionWatch policy={policy} />);
    await advance(26 * MINUTE);
    await user().click(screen.getAllByRole("button", { name: m.signOut }).at(-1)!);
    expect(replace).not.toHaveBeenCalled();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      messages.problems.signOutFailed.title,
    );
  });

  it("says the session ended when the time is up and the server agrees", async () => {
    adminRequest.mockResolvedValue({ ok: false, status: 401 });
    render(<SessionWatch policy={policy} />);
    await advance(31 * MINUTE);
    const dialog = screen.getByRole("dialog", { name: m.endedTitle });
    expect(dialog).toHaveTextContent(m.endedDetail);

    // Escape does nothing here, so nothing can be dismissed by accident.
    await user().keyboard("{Escape}");
    expect(screen.getByRole("dialog", { name: m.endedTitle })).toBeInTheDocument();

    await user().click(screen.getByRole("button", { name: m.endedConfirm }));
    expect(replace).toHaveBeenCalledWith("/sign-in?reason=expired&next=%2Fadmin%2Faccount");
  });

  it("does not say it ended if the server says the session is still alive", async () => {
    render(<SessionWatch policy={policy} />); // me answers ok: renewed from another tab
    await advance(31 * MINUTE);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("keeps asking, and says why, when the server cannot be reached", async () => {
    adminRequest.mockResolvedValue({ ok: false, status: 0 });
    render(<SessionWatch policy={policy} />);
    await advance(31 * MINUTE);
    expect(screen.getByRole("dialog", { name: m.stayTitle })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(m.refreshFailed.title);
  });
});
