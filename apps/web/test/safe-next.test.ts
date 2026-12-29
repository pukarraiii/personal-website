import { describe, expect, it } from "vitest";
import { safeNext, withNext } from "../src/lib/safe-next";

describe("safeNext", () => {
  it("accepts paths inside the Dashboard", () => {
    expect(safeNext("/admin")).toBe("/admin");
    expect(safeNext("/admin/account")).toBe("/admin/account");
    expect(safeNext("/admin/audit")).toBe("/admin/audit");
  });
  it("refuses anything that could leave the site or the Dashboard", () => {
    for (const bad of [
      "https://evil.example",
      "//evil.example",
      "/\\evil.example",
      "/admin/../sign-in",
      "/admin?x=1",
      "/admin#top",
      "/administrator",
      "/sign-in",
      "javascript:alert(1)",
      "",
      null,
      undefined,
      "/admin/" + "a".repeat(200),
    ]) {
      expect(safeNext(bad as string | null | undefined)).toBeNull();
    }
  });
  it("adds next only when it is safe, and joins an existing query with &", () => {
    expect(withNext("/sign-in/verify", "/admin/account")).toBe(
      "/sign-in/verify?next=%2Fadmin%2Faccount",
    );
    expect(withNext("/sign-in?reason=reauth", "/admin/account")).toBe(
      "/sign-in?reason=reauth&next=%2Fadmin%2Faccount",
    );
    expect(withNext("/sign-in/verify", "https://evil.example")).toBe("/sign-in/verify");
  });
});
