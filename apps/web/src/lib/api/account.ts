import "server-only";
import { cookies } from "next/headers";
import { API_BASE_URL, API_PREFIX } from "./config";

export type AdminGet<T> =
  | { status: "ok"; data: T }
  | { status: "signed_out" }
  | { status: "second_factor_required" }
  | { status: "forbidden" }
  | { status: "invalid" }
  | { status: "not_found" }
  | { status: "unavailable" };

/**
 * Server-side call to a Dashboard API route (web CLAUDE.md, Dashboard specifics). The API decides;
 * this only forwards the visitor's cookie and reports the answer. Nothing here is trusted client
 * state.
 */
export async function adminGet<T>(path: string): Promise<AdminGet<T>> {
  try {
    const cookieHeader = (await cookies())
      .getAll()
      .map((c) => `${c.name}=${c.value}`)
      .join("; ");
    if (!cookieHeader) return { status: "signed_out" };

    const res = await fetch(`${API_BASE_URL}${API_PREFIX}/admin${path}`, {
      headers: { cookie: cookieHeader },
      cache: "no-store",
    });
    if (res.status === 401) return { status: "signed_out" };
    if (res.status === 403) {
      const body = (await res.json().catch(() => null)) as { error?: { code?: string } } | null;
      return body?.error?.code === "second_factor_required"
        ? { status: "second_factor_required" }
        : { status: "forbidden" };
    }
    if (res.status === 400) return { status: "invalid" };
    if (res.status === 404) return { status: "not_found" };
    if (!res.ok) return { status: "unavailable" };
    return { status: "ok", data: (await res.json()) as T };
  } catch {
    return { status: "unavailable" };
  }
}

export interface AccountUser {
  id: string;
  name: string;
  email: string;
  role: string;
}

/** The numbers the Dashboard needs to look after the session; the API owns them (FR-AUT-13). */
export interface SessionPolicy {
  idleSeconds: number;
  warnBeforeSeconds: number;
  refreshEverySeconds: number;
}

export type AccountResult =
  | { status: "ok"; user: AccountUser; session: SessionPolicy }
  | { status: "signed_out" }
  | { status: "second_factor_required" }
  | { status: "unavailable" };

export async function getAccount(): Promise<AccountResult> {
  const result = await adminGet<{ user: AccountUser; session: SessionPolicy }>("/account/me");
  if (result.status === "ok") {
    return { status: "ok", user: result.data.user, session: result.data.session };
  }
  if (result.status === "forbidden" || result.status === "invalid") return { status: "signed_out" };
  if (result.status === "not_found") return { status: "unavailable" };
  return result;
}

export interface SessionRow {
  id: string;
  createdAt: string;
  lastActiveAt: string;
  ipAddress: string | null;
  device: string;
  current: boolean;
}

export interface AuditRow {
  id: string;
  actorId: string | null;
  action: string;
  outcome: "success" | "failure";
  createdAt: string;
}

export interface OverviewAlert {
  id: string;
  severity: "info" | "warning" | "error";
  count: number;
  since: string;
  latestAt: string | null;
}

/** What the Overview shows; a part is missing when the role may not see it. */
export interface OverviewData {
  content?: {
    counts: Record<"DRAFT" | "SCHEDULED" | "PUBLISHED" | "UNPUBLISHED" | "TRASH", number>;
    scheduled: { id: string; type: string; title: string; scheduledFor: string }[];
  };
  alerts?: OverviewAlert[];
}
