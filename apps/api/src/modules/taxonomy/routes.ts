import {
  deleteTaxonomySchema,
  mergeTaxonomySchema,
  taxonomyKindSchema,
  taxonomyNameSchema,
} from "@app/shared";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { parse } from "../../lib/validate.js";
import { getAuthContext, requirePermission } from "../../middleware/session.js";
import type { TaxonomyActor, TaxonomyService } from "./service.js";

const kindParams = z.object({ kind: taxonomyKindSchema }).strict();
const itemParams = z.object({ kind: taxonomyKindSchema, id: z.string().min(1).max(64) }).strict();

function actorOf(req: Request, res: Response): TaxonomyActor {
  return {
    id: getAuthContext(res).user.id,
    ipAddress: req.ip ?? null,
    userAgent: req.get("user-agent") ?? null,
  };
}

// Mounted at /api/v1/admin/taxonomy behind the session and origin checks. Permission: content:manage.
export function taxonomyAdminRouter(service: TaxonomyService) {
  const router = Router();
  router.use(requirePermission("content:manage"));

  router.get("/:kind", async (req, res) => {
    const { kind } = parse(kindParams, req.params);
    res.json({ items: await service.list(kind) });
  });

  router.post("/:kind", async (req, res) => {
    const { kind } = parse(kindParams, req.params);
    const { name } = parse(taxonomyNameSchema, req.body);
    res.status(201).json(await service.create(actorOf(req, res), kind, name));
  });

  router.get("/:kind/:id/usage", async (req, res) => {
    const { kind, id } = parse(itemParams, req.params);
    res.json({ projects: await service.usage(kind, id) });
  });

  router.patch("/:kind/:id", async (req, res) => {
    const { kind, id } = parse(itemParams, req.params);
    const { name } = parse(taxonomyNameSchema, req.body);
    res.json(await service.rename(actorOf(req, res), kind, id, name));
  });

  router.post("/:kind/:id/merge", async (req, res) => {
    const { kind, id } = parse(itemParams, req.params);
    const { intoId } = parse(mergeTaxonomySchema, req.body);
    res.json(await service.merge(actorOf(req, res), kind, id, intoId));
  });

  router.post("/:kind/:id/delete", async (req, res) => {
    const { kind, id } = parse(itemParams, req.params);
    const choice = parse(deleteTaxonomySchema, req.body);
    await service.remove(actorOf(req, res), kind, id, choice);
    res.status(204).end();
  });

  return router;
}

// Mounted at /api/v1/public. No session: only categories and tags a live project uses.
export function taxonomyPublicRouter(service: TaxonomyService) {
  const router = Router();
  router.get("/taxonomy", async (_req, res) => {
    res.json(await service.listPublic());
  });
  return router;
}
