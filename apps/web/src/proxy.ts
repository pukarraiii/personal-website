import { NextResponse, type NextRequest } from "next/server";

// Maintenance mode (PGS-07, PGS-08). A page cannot set its own status, so this runs first: while
// the Owner has maintenance mode on, public addresses show the maintenance page with status 503.
// The Dashboard, sign-in and the API stay open so the Owner can turn it off again. If the setting
// cannot be read the site is shown (an outage must not take the whole site down with it).

const API_URL = process.env["NEXT_PUBLIC_API_URL"] ?? "http://localhost:4000";
const CACHE_MS = 10_000;

const OPEN_PREFIXES = [
  "/admin",
  "/sign-in",
  "/setup-authenticator",
  "/forgot-password",
  "/reset-password",
  "/maintenance",
  "/api",
];

let cached: { on: boolean; at: number } | null = null;

async function maintenanceOn(): Promise<boolean> {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.on;
  try {
    const res = await fetch(`${API_URL}/api/v1/public/settings`, {
      cache: "no-store",
      signal: AbortSignal.timeout(1500),
    });
    if (!res.ok) return false;
    const body = (await res.json()) as { settings?: { locale?: { maintenanceMode?: boolean } } };
    cached = { on: body.settings?.locale?.maintenanceMode === true, at: Date.now() };
    return cached.on;
  } catch {
    return false;
  }
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (OPEN_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) {
    return NextResponse.next();
  }
  if (!(await maintenanceOn())) return NextResponse.next();
  const response = NextResponse.rewrite(new URL("/maintenance", request.url), { status: 503 });
  response.headers.set("Retry-After", "3600");
  response.headers.set("Cache-Control", "no-store");
  return response;
}

export const config = {
  // Not the framework's own files or anything with a file extension (pictures, robots.txt, sitemap.xml).
  matcher: ["/((?!_next/|.*\\..*).*)"],
};
