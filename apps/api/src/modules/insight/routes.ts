import { Router } from "express";
import { getAuthContext } from "../../middleware/session.js";
import type { OverviewService } from "./service.js";

// Mounted behind requireSession and the trusted-origin check. Each part of the answer is included
// only if the role holds the permission for it (deny by default); no permission means an empty one.
export function overviewRouter(service: OverviewService) {
  const router = Router();
  router.get("/", async (_req, res) => {
    res.json(await service.get(getAuthContext(res).user.role));
  });
  return router;
}
