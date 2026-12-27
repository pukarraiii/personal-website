import "server-only";
import { cookies } from "next/headers";
import { API_BASE_URL, API_PREFIX } from "./config";

export type AccountResult =
  | { status: "ok"; user: { id: string; name: string; email: string; role: string } }
  | { status: "signed_out" }
  | { status: "second_factor_required" }
  | { status: "unavailable" };

/**
 * Server-side session check (web CLAUDE.md, Dashboard specifics). The API decides; this only
 * forwards the visitor's cookie and reports the answer. Nothing here is trusted client state.
 */
export async function getAccount(): Promise<AccountResult> {
  try {
    const cookieHeader = (await cookies())
      .getAll()
      .map((c) => `${c.name}=${c.value}`)
      .join("; ");
    if (!cookieHeader) return { status: "signed_out" };

    const res = await fetch(`${API_BASE_URL}${API_PREFIX}/admin/account/me`, {
      headers: { cookie: cookieHeader },
      cache: "no-store",
    });
    if (res.status === 401) return { status: "signed_out" };
    if (res.status === 403) {
      const body = (await res.json().catch(() => null)) as { error?: { code?: string } } | null;
      return body?.error?.code === "second_factor_required"
        ? { status: "second_factor_required" }
        : { status: "signed_out" };
    }
    if (!res.ok) return { status: "unavailable" };
    const body = (await res.json()) as {
      user: { id: string; name: string; email: string; role: string };
    };
    return { status: "ok", user: body.user };
  } catch {
    return { status: "unavailable" };
  }
}
