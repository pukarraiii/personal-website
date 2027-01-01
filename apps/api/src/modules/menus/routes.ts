import { menuEntrySchema, reorderMenuSchema, updateMenuEntrySchema } from "@app/shared";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { parse } from "../../lib/validate.js";
import { getAuthContext, requirePermission } from "../../middleware/session.js";
import type { MenuActor, MenuService } from "./service.js";

const idParams = z.object({ id: z.string().min(1).max(64) }).strict();

function actorOf(req: Request, res: Response): MenuActor {
  return {
    id: getAuthContext(res).user.id,
    ipAddress: req.ip ?? null,
    userAgent: req.get("user-agent") ?? null,
  };
}

// Mounted at /api/v1/admin/menus behind the session and origin checks. Permission: content:manage.
export function menusAdminRouter(service: MenuService) {
  const router = Router();
  router.use(requirePermission("content:manage"));

  router.get("/", async (_req, res) => {
    res.json({ entries: await service.list() });
  });

  router.post("/", async (req, res) => {
    const input = parse(menuEntrySchema, req.body);
    res.status(201).json(await service.create(actorOf(req, res), input));
  });

  router.post("/reorder", async (req, res) => {
    const { menu, ids } = parse(reorderMenuSchema, req.body);
    await service.reorder(actorOf(req, res), menu, ids);
    res.status(204).end();
  });

  router.patch("/:id", async (req, res) => {
    const { id } = parse(idParams, req.params);
    const input = parse(updateMenuEntrySchema, req.body);
    res.json(await service.update(actorOf(req, res), id, input));
  });

  router.delete("/:id", async (req, res) => {
    const { id } = parse(idParams, req.params);
    await service.remove(actorOf(req, res), id);
    res.status(204).end();
  });

  return router;
}

// Mounted at /api/v1/public. No session: visitors see only visible entries with a published target.
export function menusPublicRouter(service: MenuService) {
  const router = Router();
  router.get("/menus", async (_req, res) => {
    res.json(await service.getPublic());
  });
  return router;
}
