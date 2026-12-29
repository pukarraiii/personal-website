"use client";

import { createAuthClient } from "better-auth/client";
import { twoFactorClient } from "better-auth/client/plugins";
import { API_BASE_URL, API_PREFIX } from "./config";

// The only place the browser talks to the API's auth routes. The session lives in an HttpOnly
// cookie; nothing is kept in localStorage.
export const authClient = createAuthClient({
  baseURL: API_BASE_URL,
  basePath: `${API_PREFIX}/auth`,
  fetchOptions: { credentials: "include" },
  plugins: [twoFactorClient()],
});

export interface AuthFailure {
  status: number;
  code?: string | undefined;
}

/** Network failures have no status; callers show a "check your connection" message for them. */
export function describeFailure(error: unknown): AuthFailure {
  const e = error as { status?: number; code?: string } | null | undefined;
  return { status: e?.status ?? 0, code: e?.code };
}
