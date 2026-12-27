import { describe, expect, it } from "vitest";
import { authenticatorCodeSchema, recoveryCodeSchema, signInSchema } from "./auth.js";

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
