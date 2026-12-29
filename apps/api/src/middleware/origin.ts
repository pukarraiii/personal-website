import type { RequestHandler } from "express";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function originOf(value: string): string | null {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

/**
 * FR-ACC-05: another website must not be able to act in the Owner's name. Every state-changing
 * request must come from the configured web origin (Origin, else Referer). SameSite=Lax cookies
 * are a second layer, not the only one.
 */
export function requireTrustedOrigin(webOrigin: string): RequestHandler {
  const trusted = new URL(webOrigin).origin;
  return (req, res, next) => {
    if (SAFE_METHODS.has(req.method)) return next();
    const source = req.get("origin") ?? req.get("referer");
    if (source && originOf(source) === trusted) return next();
    return res.status(403).json({
      error: { code: "untrusted_origin", message: "This request did not come from the website." },
    });
  };
}
