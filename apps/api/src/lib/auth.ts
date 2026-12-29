import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { twoFactor } from "better-auth/plugins/two-factor";
import type { Env } from "../config/env.js";
import { AUTH_POLICY } from "../config/policy.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import type { AuditService } from "../modules/audit/service.js";
import { FRESH_SIGN_IN_PATHS, isFresh } from "../modules/auth/fresh.js";
import { checkPassword, PASSWORD_PROBLEM_MESSAGE } from "../modules/auth/password-policy.js";
import type { LoginThrottle } from "../modules/auth/throttle.js";
import { passwordChangedEmail, resetLinkEmail } from "../modules/auth/emails.js";
import type { Mailer } from "../integrations/mailer/mailer.js";

const PASSWORD_SET_PATHS = new Set(["/change-password", "/reset-password", "/set-password"]);

interface Deps {
  env: Env;
  prisma: PrismaClient;
  audit: AuditService;
  throttle: LoginThrottle;
  mailer: Mailer;
}

function clientInfo(headers: Headers | undefined) {
  return {
    ipAddress: headers?.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
    userAgent: headers?.get("user-agent") ?? null,
  };
}

export function createAuth({ env, prisma, audit, throttle, mailer }: Deps) {
  const production = env.NODE_ENV === "production";

  return betterAuth({
    appName: "Tarakhuk Pukar",
    baseURL: env.BETTER_AUTH_URL,
    basePath: "/api/v1/auth",
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: [env.WEB_ORIGIN],
    telemetry: { enabled: false },
    database: prismaAdapter(prisma, { provider: "postgresql" }),

    emailAndPassword: {
      enabled: true,
      disableSignUp: true, // FR-AUT-17: no public registration
      minPasswordLength: AUTH_POLICY.passwordMinLength,
      maxPasswordLength: AUTH_POLICY.passwordMaxLength,
      autoSignIn: false,
      revokeSessionsOnPasswordReset: true, // FR-AUT-12
      resetPasswordTokenExpiresIn: AUTH_POLICY.resetLinkSeconds, // FR-AUT-11
      // Not awaited: answering faster or slower for a real account would reveal that it exists
      // (FR-AUT-10). A failed send is logged; the request still gets the same answer.
      sendResetPassword: async ({ user, url }) => {
        void mailer
          .send(resetLinkEmail(user.email, url, Math.round(AUTH_POLICY.resetLinkSeconds / 60)))
          .catch((err: unknown) => console.error("reset e-mail failed", err));
      },
      // FR-AUT-12 and NTF: tell the Owner when the password changes.
      onPasswordReset: async ({ user }) => {
        void mailer
          .send(passwordChangedEmail(user.email))
          .catch((err: unknown) => console.error("password-changed e-mail failed", err));
      },
    },

    session: {
      expiresIn: AUTH_POLICY.sessionIdleSeconds, // FR-AUT-13: idle timeout (sliding)
      updateAge: 60,
      freshAge: AUTH_POLICY.freshSignInSeconds, // FR-AUT-15
      cookieCache: { enabled: false }, // every request checks the database, so revocation is immediate
    },

    advanced: {
      // Always on: Better Auth skips origin checks under NODE_ENV=test unless this is explicit.
      disableOriginCheck: false,
      useSecureCookies: production,
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax", secure: production },
      ...(env.COOKIE_DOMAIN
        ? { crossSubDomainCookies: { enabled: true, domain: env.COOKIE_DOMAIN } }
        : {}),
    },

    user: {
      additionalFields: {
        role: { type: "string", required: false, defaultValue: "owner", input: false },
      },
    },

    plugins: [
      twoFactor({
        issuer: "Tarakhuk Pukar",
        // FR-AUT-02: a time-based authenticator code. E-mail codes (otpOptions) are not configured.
        accountLockout: {
          enabled: true,
          maxFailedAttempts: 5,
          durationSeconds: AUTH_POLICY.lockSeconds,
        },
      }),
    ],

    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path === "/sign-in/email") {
          const email = String((ctx.body as { email?: unknown } | undefined)?.email ?? "");
          if (email && (await throttle.isLocked(email))) {
            throw new APIError("TOO_MANY_REQUESTS", {
              message: "Too many attempts. Try again later.",
            });
          }
        }
        // FR-AUT-15: Better Auth only checks freshness on a few routes, so the password and
        // second-factor routes are gated here. No session: the route itself answers 401.
        if (FRESH_SIGN_IN_PATHS.has(ctx.path)) {
          const current = await getSessionFromCtx(ctx);
          if (current?.session && !isFresh(new Date(current.session.createdAt))) {
            throw new APIError("FORBIDDEN", {
              message: "Sign in again to continue.",
              code: "REAUTHENTICATION_REQUIRED",
            });
          }
        }
        if (PASSWORD_SET_PATHS.has(ctx.path)) {
          const body = (ctx.body ?? {}) as { newPassword?: unknown };
          // On reset the signed-in user is unknown, so find the e-mail from the reset token.
          let email: string | undefined;
          if (ctx.path === "/reset-password") {
            const token = String((ctx.body as { token?: unknown } | undefined)?.token ?? "");
            const found = token
              ? await ctx.context.internalAdapter.findVerificationValue(`reset-password:${token}`)
              : null;
            const user = found ? await ctx.context.internalAdapter.findUserById(found.value) : null;
            email = user?.email;
          } else {
            email = (await getSessionFromCtx(ctx))?.user.email;
          }
          const problem = checkPassword(String(body.newPassword ?? ""), email);
          if (problem) {
            throw new APIError("BAD_REQUEST", { message: PASSWORD_PROBLEM_MESSAGE[problem] });
          }
          // FR-AUT-12: a password change ends every other session, whatever the client asks for.
          if (ctx.path === "/change-password") {
            return { context: { body: { ...body, revokeOtherSessions: true } } };
          }
        }
      }),

      after: createAuthMiddleware(async (ctx) => {
        const returned = ctx.context.returned;
        const failed = returned instanceof APIError;
        const info = clientInfo(ctx.headers ?? undefined);

        if (ctx.path === "/sign-in/email") {
          const email = String((ctx.body as { email?: unknown } | undefined)?.email ?? "");
          if (failed && email) {
            const locked = await throttle.recordFailure(email);
            await audit.record({
              action: locked ? "auth.account_locked" : "auth.sign_in_failed",
              outcome: "failure",
              ...info,
            });
          } else if (!failed && email) {
            await throttle.reset(email);
          }
          return;
        }

        const session = ctx.context.newSession;
        if (
          session &&
          (ctx.path.startsWith("/two-factor/verify") || ctx.path === "/sign-in/email")
        ) {
          await audit.record({
            actorId: session.user.id,
            action: "auth.sign_in",
            outcome: "success",
            ...info,
          });
          return;
        }
        if (ctx.path.startsWith("/two-factor/verify") && failed) {
          await audit.record({ action: "auth.second_factor_failed", outcome: "failure", ...info });
          return;
        }
        const audited: Record<string, string> = {
          "/sign-out": "auth.sign_out",
          "/request-password-reset": "auth.password_reset_requested",
          "/change-password": "auth.password_changed",
          "/reset-password": "auth.password_reset",
          "/two-factor/enable": "auth.second_factor_enrolled",
          "/two-factor/disable": "auth.second_factor_disabled",
          "/two-factor/generate-backup-codes": "auth.recovery_codes_replaced",
        };
        const action = audited[ctx.path];
        if (action) {
          await audit.record({
            actorId: ctx.context.session?.user.id ?? null,
            action,
            outcome: failed ? "failure" : "success",
            ...info,
          });
        }
      }),
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
