// After signing in again the owner returns to where they were. Only paths inside the Dashboard are
// accepted, so a crafted link cannot send someone to another website (open redirect).
const ALLOWED = /^\/admin(\/[a-z0-9_-]+)*$/i;

export function safeNext(value: string | null | undefined): string | null {
  if (!value || value.length > 100) return null;
  return ALLOWED.test(value) ? value : null;
}

/** Appends ?next=… to an auth path when the value is safe. */
export function withNext(path: string, next: string | null | undefined): string {
  const safe = safeNext(next);
  return safe ? `${path}${path.includes("?") ? "&" : "?"}next=${encodeURIComponent(safe)}` : path;
}
