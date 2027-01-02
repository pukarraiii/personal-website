import { toNodeHandler } from "better-auth/node";
import cors from "cors";
import express from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import type { Env } from "./config/env.js";
import type { PrismaClient } from "./generated/prisma/client.js";
import type { Auth } from "./lib/auth.js";
import { errorHandler, notFound } from "./middleware/errors.js";
import { requireTrustedOrigin } from "./middleware/origin.js";
import { requirePermission, requireSession } from "./middleware/session.js";
import { AUTH_POLICY } from "./config/policy.js";
import { auditRouter } from "./modules/audit/routes.js";
import type { AuditService } from "./modules/audit/service.js";
import { accountRouter } from "./modules/auth/routes.js";
import { sessionsRouter } from "./modules/auth/sessions.js";
import {
  contentAdminRouter,
  contentPublicRouter,
  type ContentService,
} from "./modules/content/index.js";
import { healthRouter } from "./modules/health/routes.js";
import { overviewRouter, type OverviewService } from "./modules/insight/index.js";
import { menusAdminRouter, menusPublicRouter, type MenuService } from "./modules/menus/index.js";
import {
  taxonomyAdminRouter,
  taxonomyPublicRouter,
  type TaxonomyService,
} from "./modules/taxonomy/index.js";
import { mediaAdminRouter, mediaPublicRouter, type MediaService } from "./modules/media/index.js";
import {
  settingsAdminRouter,
  settingsPublicRouter,
  type SettingsService,
} from "./modules/settings/index.js";

export interface AppDeps {
  env: Env;
  auth: Auth;
  audit: AuditService;
  prisma: PrismaClient;
  content: ContentService;
  settings: SettingsService;
  overview: OverviewService;
  media: MediaService;
  taxonomy: TaxonomyService;
  menus: MenuService;
  /** Development and tests only: the folder the local file store writes to, served at /media-files. */
  mediaFiles?: { directory: string } | undefined;
}

// Builds the app without listening, so tests can call it in-process.
export function createApp({
  env,
  auth,
  audit,
  prisma,
  content,
  settings,
  overview,
  media,
  taxonomy,
  menus,
  mediaFiles,
}: AppDeps) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", env.NODE_ENV === "production" ? 1 : false);
  app.use(helmet());
  app.use(cors({ origin: env.WEB_ORIGIN, credentials: true }));
  app.use(
    rateLimit({
      windowMs: 60_000,
      limit: env.RATE_LIMIT_PER_MINUTE,
      standardHeaders: true,
      legacyHeaders: false,
    }),
  );

  // NFR-SEC-08: tighter limit on sign-in and recovery. Better Auth must see the raw body, so
  // it is mounted before express.json().
  app.use(
    "/api/v1/auth",
    rateLimit({
      windowMs: 60_000,
      limit: env.AUTH_RATE_LIMIT_PER_MINUTE,
      standardHeaders: true,
      legacyHeaders: false,
    }),
  );
  // FR-AUT-11: a tight limit on reset requests, so the form cannot be used to flood an inbox.
  app.use(
    "/api/v1/auth/request-password-reset",
    rateLimit({
      windowMs: AUTH_POLICY.resetRequestWindowSeconds * 1000,
      limit: env.RESET_REQUEST_LIMIT ?? AUTH_POLICY.resetRequestLimit,
      standardHeaders: true,
      legacyHeaders: false,
    }),
  );
  app.all("/api/v1/auth/*splat", toNodeHandler(auth));

  // Development only: files from the local store. Never executed or sniffed: the type comes from the
  // file name the app chose, `nosniff` is on, and the policy forbids loading or running anything.
  if (mediaFiles && env.NODE_ENV !== "production") {
    app.use(
      "/media-files",
      express.static(mediaFiles.directory, {
        index: false,
        dotfiles: "deny",
        setHeaders: (res) => {
          res.setHeader("X-Content-Type-Options", "nosniff");
          res.setHeader(
            "Content-Security-Policy",
            "default-src 'none'; style-src 'unsafe-inline'; sandbox",
          );
          res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
        },
      }),
    );
  }

  app.use(express.json({ limit: "100kb" }));
  app.use("/api/v1/health", healthRouter);
  // Visitors: published content only, no session (BR-01).
  app.use("/api/v1/public", contentPublicRouter(content));
  app.use("/api/v1/public", settingsPublicRouter(settings));
  app.use("/api/v1/public", mediaPublicRouter(media));
  app.use("/api/v1/public", menusPublicRouter(menus));
  app.use("/api/v1/public", taxonomyPublicRouter(taxonomy));

  // Everything under /admin needs a live session with a second factor, then a permission.
  const admin = express.Router();
  admin.use(requireTrustedOrigin(env.WEB_ORIGIN));
  admin.use(requireSession(auth));
  admin.use("/account", accountRouter);
  admin.use("/account/sessions", sessionsRouter(prisma, audit));
  admin.use("/audit", requirePermission("audit:read"), auditRouter(audit));
  admin.use("/content", contentAdminRouter(content));
  admin.use("/taxonomy", taxonomyAdminRouter(taxonomy));
  admin.use("/menus", menusAdminRouter(menus));
  admin.use("/settings", settingsAdminRouter(settings));
  admin.use("/overview", overviewRouter(overview));
  admin.use(
    "/media",
    rateLimit({
      windowMs: 60_000,
      limit: env.MEDIA_RATE_LIMIT_PER_MINUTE,
      skip: (req) => req.method === "GET",
      standardHeaders: true,
      legacyHeaders: false,
    }),
    mediaAdminRouter(media),
  );
  app.use("/api/v1/admin", admin);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
