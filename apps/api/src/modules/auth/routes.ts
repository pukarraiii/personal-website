import { Router } from "express";
import { ROLE_PERMISSIONS } from "../../config/policy.js";
import { getAuthContext } from "../../middleware/session.js";

// Admin-side account routes (mounted behind requireSession). Better Auth serves sign-in itself.
export const accountRouter = Router();

accountRouter.get("/me", (_req, res) => {
  const { user } = getAuthContext(res);
  res.json({
    user: { id: user.id, name: user.name, email: user.email, role: user.role },
    permissions: ROLE_PERMISSIONS[user.role] ?? [],
  });
});
