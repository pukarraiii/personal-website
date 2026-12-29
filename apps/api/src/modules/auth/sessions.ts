import { Router } from "express";
import { z } from "zod";
import type { PrismaClient } from "../../generated/prisma/client.js";
import { getAuthContext } from "../../middleware/session.js";
import type { AuditService } from "../audit/service.js";
import { describeDevice } from "./device.js";

const idParams = z.object({ id: z.string().min(1).max(64) }).strict();

const notFound = {
  error: { code: "not_found", message: "That session was not found." },
};

function clientInfo(req: { ip?: string | undefined; get(name: string): string | undefined }) {
  return { ipAddress: req.ip ?? null, userAgent: req.get("user-agent") ?? null };
}

// FR-AUT-14: the Owner can view active sessions and end any or all of them.
// Mounted behind requireSession. Always scoped to the signed-in user, never to a client-sent id.
// Ending a session needs no fresh sign-in: it only ever reduces access.
export function sessionsRouter(prisma: PrismaClient, audit: AuditService) {
  const router = Router();

  router.get("/", async (_req, res, next) => {
    try {
      const { user, session } = getAuthContext(res);
      const rows = await prisma.session.findMany({
        where: { userId: user.id, expiresAt: { gt: new Date() } },
        orderBy: { updatedAt: "desc" },
        take: 50,
        select: { id: true, createdAt: true, updatedAt: true, ipAddress: true, userAgent: true },
      });
      // Never the token: it is the credential.
      res.json({
        sessions: rows.map((row) => ({
          id: row.id,
          createdAt: row.createdAt,
          lastActiveAt: row.updatedAt,
          ipAddress: row.ipAddress,
          device: describeDevice(row.userAgent),
          current: row.id === session.id,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post("/revoke-others", async (req, res, next) => {
    try {
      const { user, session } = getAuthContext(res);
      const { count } = await prisma.session.deleteMany({
        where: { userId: user.id, id: { not: session.id } },
      });
      await audit.record({
        actorId: user.id,
        action: "auth.other_sessions_ended",
        outcome: "success",
        detail: { count },
        ...clientInfo(req),
      });
      res.json({ ended: count });
    } catch (err) {
      next(err);
    }
  });

  router.post("/:id/revoke", async (req, res, next) => {
    try {
      const params = idParams.safeParse(req.params);
      if (!params.success) return res.status(404).json(notFound);
      const { user, session } = getAuthContext(res);
      if (params.data.id === session.id) {
        return res.status(400).json({
          error: { code: "current_session", message: "Use Sign out to end this session." },
        });
      }
      const { count } = await prisma.session.deleteMany({
        where: { id: params.data.id, userId: user.id },
      });
      if (count === 0) return res.status(404).json(notFound);
      await audit.record({
        actorId: user.id,
        action: "auth.session_ended",
        objectType: "session",
        objectId: params.data.id,
        outcome: "success",
        ...clientInfo(req),
      });
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  return router;
}
