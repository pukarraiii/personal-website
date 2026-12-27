import { Router } from "express";

export const healthRouter = Router();

// No secrets, no internals.
healthRouter.get("/", (_req, res) => {
  res.json({ status: "ok" });
});
