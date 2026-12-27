import { Router } from "express";
import { z } from "zod";
import type { AuditService } from "./service.js";

const query = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  before: z.coerce.date().optional(),
});

// Mounted behind requireSession + requirePermission("audit:read").
export function auditRouter(audit: AuditService) {
  const router = Router();
  router.get("/", async (req, res, next) => {
    try {
      const parsed = query.safeParse(req.query);
      if (!parsed.success) {
        return res
          .status(400)
          .json({ error: { code: "invalid_request", message: "Invalid query." } });
      }
      res.json({ entries: await audit.list(parsed.data.limit, parsed.data.before) });
    } catch (err) {
      next(err);
    }
  });
  return router;
}
