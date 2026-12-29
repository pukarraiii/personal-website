import { describe, expect, it } from "vitest";
import {
  authenticatorCodeSchema,
  changePasswordSchema,
  forgotPasswordSchema,
  newPasswordSchema,
  recoveryCodeSchema,
  signInSchema,
} from "./auth.js";

describe("sign-in schemas", () => {
  it("accepts an e-mail and any non-empty password", () => {
    expect(signInSchema.safeParse({ email: "a@b.co", password: "x" }).success).toBe(true);
  });
  it("rejects blank, malformed and unknown fields", () => {
    expect(signInSchema.safeParse({ email: "", password: "x" }).success).toBe(false);
    expect(signInSchema.safeParse({ email: "nope", password: "x" }).success).toBe(false);
    expect(signInSchema.safeParse({ email: "a@b.co", password: "" }).success).toBe(false);
    expect(signInSchema.safeParse({ email: "a@b.co", password: "x", role: "owner" }).success).toBe(
      false,
    );
  });
  it("takes a six-digit code, ignoring spaces", () => {
    expect(authenticatorCodeSchema.parse({ code: "123 456" }).code).toBe("123456");
    expect(authenticatorCodeSchema.safeParse({ code: "12345" }).success).toBe(false);
    expect(authenticatorCodeSchema.safeParse({ code: "12345a" }).success).toBe(false);
  });
  it("takes a recovery code of sensible length", () => {
    expect(recoveryCodeSchema.safeParse({ code: "abcde-12345" }).success).toBe(true);
    expect(recoveryCodeSchema.safeParse({ code: "abc" }).success).toBe(false);
  });
});

describe("password reset schemas", () => {
  it("takes an e-mail and nothing else", () => {
    expect(forgotPasswordSchema.safeParse({ email: " a@b.co " }).success).toBe(true);
    expect(forgotPasswordSchema.safeParse({ email: "nope" }).success).toBe(false);
    expect(forgotPasswordSchema.safeParse({ email: "a@b.co", extra: 1 }).success).toBe(false);
  });
  it("enforces 12 to 128 characters (11, 12, 128, 129)", () => {
    const ok = (n: number) =>
      newPasswordSchema.safeParse({ password: "a".repeat(n), repeat: "a".repeat(n) }).success;
    expect(ok(11)).toBe(false);
    expect(ok(12)).toBe(true);
    expect(ok(128)).toBe(true);
    expect(ok(129)).toBe(false);
  });
  it("requires the repeat to match", () => {
    const r = newPasswordSchema.safeParse({ password: "a".repeat(12), repeat: "b".repeat(12) });
    expect(r.success).toBe(false);
  });
});

describe("change password schema", () => {
  const good = {
    current: "old passphrase one",
    password: "a long new passphrase",
    repeat: "a long new passphrase",
  };
  it("accepts a new password of 12 to 128 characters that is typed twice", () => {
    expect(changePasswordSchema.safeParse(good).success).toBe(true);
  });
  it("rejects a short, mismatched, unchanged or missing-current password", () => {
    expect(
      changePasswordSchema.safeParse({ ...good, password: "short", repeat: "short" }).success,
    ).toBe(false);
    expect(
      changePasswordSchema.safeParse({ ...good, repeat: "something else entirely" }).success,
    ).toBe(false);
    expect(
      changePasswordSchema.safeParse({ ...good, password: good.current, repeat: good.current })
        .success,
    ).toBe(false);
    expect(changePasswordSchema.safeParse({ ...good, current: "" }).success).toBe(false);
    expect(changePasswordSchema.safeParse({ ...good, extra: 1 }).success).toBe(false);
  });
});
