import type { Env } from "./config/env.js";
import { createAuth } from "./lib/auth.js";
import { createPrisma } from "./lib/prisma.js";
import { createApp } from "./app.js";
import { AuditService } from "./modules/audit/service.js";
import { LoginThrottle } from "./modules/auth/throttle.js";

/** Wires the real dependencies. Tests build their own from a test database. */
export function compose(env: Env) {
  const prisma = createPrisma(env.DATABASE_URL);
  const audit = new AuditService(prisma);
  const throttle = new LoginThrottle(prisma);
  const auth = createAuth({ env, prisma, audit, throttle });
  const app = createApp({ env, auth, audit });
  return { app, prisma, auth, audit, throttle };
}
