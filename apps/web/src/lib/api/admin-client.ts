"use client";

import { API_BASE_URL, API_PREFIX } from "./config";

export type AdminResult<T> =
  { ok: true; data: T } | { ok: false; status: number; code?: string | undefined };

// The browser's one way to call the Dashboard API's own routes (the auth routes use auth-client).
// The session is an HttpOnly cookie, sent because of `credentials: "include"`; the browser adds the
// Origin header the API checks (FR-ACC-05). A status of 0 means no answer was received.
export async function adminRequest<T = unknown>(
  method: "GET" | "POST" | "PUT",
  path: string,
  body?: unknown,
): Promise<AdminResult<T>> {
  try {
    const res = await fetch(`${API_BASE_URL}${API_PREFIX}/admin${path}`, {
      method,
      credentials: "include",
      headers: {
        Accept: "application/json",
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      cache: "no-store",
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: { code?: string } } | null;
      return { ok: false, status: res.status, code: body?.error?.code };
    }
    const data = res.status === 204 ? null : await res.json().catch(() => null);
    return { ok: true, data: data as T };
  } catch {
    return { ok: false, status: 0 };
  }
}
