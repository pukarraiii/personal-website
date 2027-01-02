import { createHash, timingSafeEqual } from "node:crypto";

// Helpers for the protected refresh route. No business rules here: it only checks who is asking
// and which cache tags they may mark stale (web CLAUDE.md, rules 2 and 4).

/** The shared secret must be long enough to be worth checking (matches the API's setting). */
const MIN_SECRET_LENGTH = 16;

/**
 * `Authorization: Bearer <secret>` compared in constant time. Both sides are hashed first, so the
 * comparison takes the same time whatever the length or content of what was sent. With no secret
 * configured nothing is accepted (permission that cannot be confirmed is refused, FR-ERR-05).
 */
export function isAuthorized(header: string | null, secret: string | undefined): boolean {
  if (!secret || secret.length < MIN_SECRET_LENGTH || !header) return false;
  const match = /^Bearer (.+)$/.exec(header);
  if (!match?.[1]) return false;
  const sent = createHash("sha256").update(match[1]).digest();
  const wanted = createHash("sha256").update(secret).digest();
  return timingSafeEqual(sent, wanted);
}

/**
 * Cache tags the API may refresh: `content`, `content:{type}`, `content:{type}:{slug}`, `settings`, `menus`.
 * Anything else is refused, so a leaked secret cannot be used to clear arbitrary caches.
 */
const TAG_PATTERN =
  /^(?:content(?::[a-z-]{1,32}(?::[\p{L}\p{N}\p{M}-]{1,100})?)?|settings|menus|media|taxonomy)$/u;
const MAX_TAGS = 20;

export function parseTags(body: unknown): string[] | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const keys = Object.keys(body);
  const tags = (body as { tags?: unknown }).tags;
  if (keys.length !== 1 || keys[0] !== "tags" || !Array.isArray(tags)) return null;
  if (tags.length === 0 || tags.length > MAX_TAGS) return null;
  if (!tags.every((tag) => typeof tag === "string" && TAG_PATTERN.test(tag))) return null;
  return [...new Set(tags as string[])];
}

export const MAX_BODY_CHARS = 4096;
