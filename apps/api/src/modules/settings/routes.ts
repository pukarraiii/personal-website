import {
  SETTING_SCHEMAS,
  settingKeySchema,
  type SettingKey,
  type SettingValues,
} from "@app/shared";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { notFoundError } from "../../lib/errors.js";
import { parse } from "../../lib/validate.js";
import { getAuthContext, requirePermission } from "../../middleware/session.js";
import type { SettingsActor, SettingsService } from "./service.js";

const keyParams = z.object({ key: z.string().max(32) }).strict();

function actorOf(req: Request, res: Response): SettingsActor {
  return {
    id: getAuthContext(res).user.id,
    ipAddress: req.ip ?? null,
    userAgent: req.get("user-agent") ?? null,
  };
}

function keyOf(req: Request): SettingKey {
  const { key } = parse(keyParams, req.params);
  const found = settingKeySchema.safeParse(key);
  if (!found.success) throw notFoundError("That setting was not found.");
  return found.data;
}

// Mounted behind requireSession and the trusted-origin check. Deny by default: settings:manage.
export function settingsAdminRouter(service: SettingsService) {
  const router = Router();
  router.use(requirePermission("settings:manage"));

  router.get("/", async (_req, res) => {
    res.json({ settings: await service.getAll() });
  });

  router.get("/:key", async (req, res) => {
    const key = keyOf(req);
    res.json({ key, value: await service.get(key) });
  });

  router.put("/:key", async (req, res) => {
    const key = keyOf(req);
    const value = parse(SETTING_SCHEMAS[key], req.body) as SettingValues[typeof key];
    const saved = await service.update(actorOf(req, res), key, value);
    res.json({ key, value: saved.value, warnings: saved.warnings });
  });

  return router;
}

// Mounted at /api/v1/public. No session.
export function settingsPublicRouter(service: SettingsService) {
  const router = Router();
  router.get("/settings", async (_req, res) => {
    res.json({ settings: await service.getPublic() });
  });
  return router;
}
