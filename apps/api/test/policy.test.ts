import { describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";
import { requireFreshSignIn, requirePermission } from "../src/middleware/session.js";
import { COMMON_PASSWORDS } from "../src/modules/auth/common-passwords.js";
import { checkPassword } from "../src/modules/auth/password-policy.js";

describe("password policy (FR-AUT-05..08)", () => {
  it("enforces length only, counted in characters", () => {
    expect(checkPassword("a".repeat(11))).toBe("too_short");
    expect(checkPassword("a-b ".repeat(3))).toBeNull(); // 12 chars, spaces allowed
    expect(checkPassword("é".repeat(12))).toBeNull(); // Unicode counted as characters
    expect(checkPassword("x1 ".repeat(25))).toBeNull(); // 75 chars, at least 64 accepted
    expect(checkPassword("a".repeat(129))).toBe("too_long");
  });
  it("imposes no composition rules", () => {
    expect(checkPassword("alllowercaseletters")).toBeNull();
  });
  it("rejects 12+ character entries of the bundled common-password list, in any letter case", () => {
    expect(COMMON_PASSWORDS.length).toBeGreaterThan(1000);
    expect(COMMON_PASSWORDS.every((p) => [...p].length >= 12)).toBe(true);
    expect(checkPassword("q1w2e3r4t5y6")).toBe("too_common");
    expect(checkPassword("QWERTY123456")).toBe("too_common");
    expect(checkPassword("startfinding")).toBe("too_common");
    expect(checkPassword("an unusual long passphrase 91")).toBeNull();
  });
  it("rejects common passwords and the e-mail name", () => {
    expect(checkPassword("Password12345")).toBe("too_common");
    expect(checkPassword("my-owner-secret-phrase", "owner@example.test")).toBe("contains_email");
  });
});

function fakeRes(auth: unknown) {
  const res = { locals: { auth }, status: vi.fn(), json: vi.fn() } as unknown as Response;
  (res.status as unknown as ReturnType<typeof vi.fn>).mockReturnValue(res);
  return res;
}

describe("permission and fresh sign-in guards", () => {
  it("lets the owner role through and stops an unknown role", () => {
    const next = vi.fn();
    requirePermission("audit:read")({} as Request, fakeRes({ user: { role: "owner" } }), next);
    expect(next).toHaveBeenCalledOnce();

    const denied = vi.fn();
    const res = fakeRes({ user: { role: "stranger" } });
    requirePermission("audit:read")({} as Request, res, denied);
    expect(denied).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(403);
  });

  it("asks for a fresh sign-in when the session is older than the window (FR-AUT-15)", () => {
    const old = fakeRes({ session: { createdAt: new Date(Date.now() - 3600_000) } });
    const next = vi.fn();
    requireFreshSignIn({} as Request, old, next);
    expect(next).not.toHaveBeenCalled();
    expect(old.status).toHaveBeenCalledWith(403);

    const fresh = fakeRes({ session: { createdAt: new Date() } });
    requireFreshSignIn({} as Request, fresh, next);
    expect(next).toHaveBeenCalledOnce();
  });
});
