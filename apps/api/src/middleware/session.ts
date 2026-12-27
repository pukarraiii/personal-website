import { fromNodeHeaders } from "better-auth/node";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import { AUTH_POLICY, ROLE_PERMISSIONS, type Permission } from "../config/policy.js";
import type { Auth } from "../lib/auth.js";

export interface AuthContext {
  user: { id: string; name: string; email: string; role: string; twoFactorEnabled: boolean };
  session: { id: string; token: string; createdAt: Date };
}

export function getAuthContext(res: Response): AuthContext {
  const ctx = res.locals["auth"] as AuthContext | undefined;
  if (!ctx) throw new Error("requireSession must run before this handler");
  return ctx;
}

const unauthenticated = (res: Response) =>
  res.status(401).json({ error: { code: "unauthenticated", message: "Sign in to continue." } });
const forbidden = (res: Response) =>
  res
    .status(403)
    .json({ error: { code: "forbidden", message: "You do not have access to this." } });

/**
 * FR-ACC-02/03/04: every admin route checks the session here, in the API.
 * An absent, expired or revoked session gets the same 401 whether or not the record exists.
 * FR-AUT-01: a session without a second factor enrolled gets no admin access.
 * FR-AUT-13: besides the idle expiry Better Auth applies, a session ends 12 h after sign-in.
 */
export function requireSession(auth: Auth): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
      if (!result) return unauthenticated(res);

      const age = Date.now() - new Date(result.session.createdAt).getTime();
      if (age > AUTH_POLICY.sessionMaxSeconds * 1000) {
        await auth.api.signOut({ headers: fromNodeHeaders(req.headers) }).catch(() => undefined);
        return unauthenticated(res);
      }
      const user = result.user as AuthContext["user"];
      if (!user.twoFactorEnabled) {
        return res.status(403).json({
          error: {
            code: "second_factor_required",
            message: "Set up your authenticator app to continue.",
          },
        });
      }
      res.locals["auth"] = {
        user,
        session: {
          id: result.session.id,
          token: result.session.token,
          createdAt: new Date(result.session.createdAt),
        },
      } satisfies AuthContext;
      next();
    } catch (err) {
      next(err);
    }
  };
}

/** FR-ACC-03: deny unless the signed-in role holds the permission. */
export function requirePermission(permission: Permission): RequestHandler {
  return (_req, res, next) => {
    const { user } = getAuthContext(res);
    if (ROLE_PERMISSIONS[user.role]?.includes(permission)) return next();
    return forbidden(res);
  };
}

/** FR-AUT-15: sensitive actions need a recent sign-in, not just a live session. */
export const requireFreshSignIn: RequestHandler = (_req, res, next) => {
  const { session } = getAuthContext(res);
  if (Date.now() - session.createdAt.getTime() <= AUTH_POLICY.freshSignInSeconds * 1000)
    return next();
  return res.status(403).json({
    error: { code: "reauthentication_required", message: "Sign in again to continue." },
  });
};
