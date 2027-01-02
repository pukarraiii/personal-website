import {
  contentTypeFromParam,
  contentTypeSchema,
  createContentSchema,
  listContentQuerySchema,
  publicListQuerySchema,
  redirectInputSchema,
  reorderContentSchema,
  revisionSchema,
  scheduleContentSchema,
  updateContentSchema,
} from "@app/shared";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { notFoundError } from "../../lib/errors.js";
import { parse } from "../../lib/validate.js";
import { getAuthContext, requirePermission } from "../../middleware/session.js";
import type { Actor, ContentService } from "./service.js";

const idParams = z.object({ id: z.string().min(1).max(64) }).strict();
const versionParams = z
  .object({ id: z.string().min(1).max(64), number: z.coerce.number().int().min(1) })
  .strict();
const proposalQuery = z
  .object({ type: contentTypeSchema, title: z.string().trim().min(1).max(200) })
  .strict();

function actorOf(req: Request, res: Response): Actor {
  return {
    id: getAuthContext(res).user.id,
    ipAddress: req.ip ?? null,
    userAgent: req.get("user-agent") ?? null,
  };
}

// Mounted behind requireSession and the trusted-origin check. Deny by default: content:manage.
export function contentAdminRouter(service: ContentService) {
  const router = Router();
  router.use(requirePermission("content:manage"));

  router.get("/", async (req, res) => {
    const query = parse(listContentQuerySchema, req.query);
    res.json({ items: await service.list(query) });
  });

  // FR-CNT-12: the Owner's order for a type (featured lists, menus of services and projects).
  router.post("/reorder", async (req, res) => {
    const { type, ids } = parse(reorderContentSchema, req.body);
    await service.reorder(actorOf(req, res), type, ids);
    res.status(204).end();
  });

  // FR-SEO-04: the Owner's view of redirects, with loops and clashes refused by the service.
  router.get("/redirects", async (_req, res) => {
    res.json({ items: await service.listRedirects() });
  });
  router.post("/redirects", async (req, res) => {
    const input = parse(redirectInputSchema, req.body);
    res.status(201).json(await service.createRedirect(actorOf(req, res), input));
  });
  router.delete("/redirects/:id", async (req, res) => {
    const { id } = parse(idParams, req.params);
    await service.deleteRedirect(actorOf(req, res), id);
    res.status(204).end();
  });

  router.get("/home", async (_req, res) => {
    res.json(await service.ensureHome());
  });

  router.get("/slug-proposal", async (req, res) => {
    const query = parse(proposalQuery, req.query);
    res.json({ slug: await service.proposeUniqueSlug(query.type, query.title) });
  });

  router.post("/", async (req, res) => {
    const input = parse(createContentSchema, req.body);
    res.status(201).json(await service.create(actorOf(req, res), input));
  });

  router.get("/:id", async (req, res) => {
    const { id } = parse(idParams, req.params);
    res.json(await service.get(id));
  });

  // FR-CNT-03: the preview is the working copy, and it needs a signed-in session.
  router.get("/:id/preview", async (req, res) => {
    const { id } = parse(idParams, req.params);
    res.json(await service.get(id));
  });

  router.patch("/:id", async (req, res) => {
    const { id } = parse(idParams, req.params);
    const input = parse(updateContentSchema, req.body);
    res.json(await service.update(actorOf(req, res), id, input));
  });

  router.post("/:id/publish", async (req, res) => {
    const { id } = parse(idParams, req.params);
    const { revision } = parse(revisionSchema, req.body);
    res.json(await service.publish(actorOf(req, res), id, revision));
  });

  router.post("/:id/duplicate", async (req, res) => {
    const { id } = parse(idParams, req.params);
    res.status(201).json(await service.duplicate(actorOf(req, res), id));
  });

  // FR-SVM-05: what else refers to this item, shown before it is deleted.
  router.get("/:id/mentions", async (req, res) => {
    const { id } = parse(idParams, req.params);
    res.json({ items: await service.mentionedBy(id) });
  });

  router.post("/:id/schedule", async (req, res) => {
    const { id } = parse(idParams, req.params);
    const input = parse(scheduleContentSchema, req.body);
    res.json(
      await service.schedule(actorOf(req, res), id, input.revision, new Date(input.scheduledFor)),
    );
  });

  router.post("/:id/unschedule", async (req, res) => {
    const { id } = parse(idParams, req.params);
    const { revision } = parse(revisionSchema, req.body);
    res.json(await service.unschedule(actorOf(req, res), id, revision));
  });

  router.post("/:id/unpublish", async (req, res) => {
    const { id } = parse(idParams, req.params);
    const { revision } = parse(revisionSchema, req.body);
    res.json(await service.unpublish(actorOf(req, res), id, revision));
  });

  router.post("/:id/trash", async (req, res) => {
    const { id } = parse(idParams, req.params);
    const { revision } = parse(revisionSchema, req.body);
    res.json(await service.trash(actorOf(req, res), id, revision));
  });

  router.post("/:id/restore", async (req, res) => {
    const { id } = parse(idParams, req.params);
    const { revision } = parse(revisionSchema, req.body);
    res.json(await service.restoreFromTrash(actorOf(req, res), id, revision));
  });

  router.get("/:id/versions", async (req, res) => {
    const { id } = parse(idParams, req.params);
    res.json({ versions: await service.versions(id) });
  });

  router.post("/:id/versions/:number/restore", async (req, res) => {
    const { id, number } = parse(versionParams, req.params);
    const { revision } = parse(revisionSchema, req.body);
    res.json(await service.restoreVersion(actorOf(req, res), id, number, revision));
  });

  return router;
}

const publicPathQuery = z.object({ path: z.string().startsWith("/").max(200) }).strict();

// Mounted at /api/v1/public. No session: visitors see only what is published (BR-01).
export function contentPublicRouter(service: ContentService) {
  const router = Router();

  router.get("/content/:type", async (req, res) => {
    const type = contentTypeFromParam(String(req.params["type"]));
    if (!type) throw notFoundError();
    const query = parse(publicListQuerySchema, req.query);
    res.json(await service.listPublished(type, query));
  });

  router.get("/content/:type/:slug", async (req, res) => {
    const type = contentTypeFromParam(String(req.params["type"]));
    const slug = String(req.params["slug"]);
    if (!type || slug.length > 200) throw notFoundError();
    res.json(await service.getPublished(type, slug));
  });

  // The web app asks here for a path it could not find: a former address redirects (BR-06).
  router.get("/redirects", async (req, res) => {
    const { path } = parse(publicPathQuery, req.query);
    const found = await service.resolveRedirect(path);
    if (!found) throw notFoundError();
    res.json({ toPath: found.toPath, status: 301 });
  });

  return router;
}
