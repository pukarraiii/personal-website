import type { Env } from "./config/env.js";
import { createAuth } from "./lib/auth.js";
import { createPrisma } from "./lib/prisma.js";
import { createApp } from "./app.js";
import { AuditService } from "./modules/audit/service.js";
import { LoginThrottle } from "./modules/auth/throttle.js";
import { DEV_MAIL_FROM } from "./config/env.js";
import { UnconfiguredMailer, type Mailer } from "./integrations/mailer/mailer.js";
import { SmtpMailer } from "./integrations/mailer/smtp.js";

/** Wires the real dependencies. Tests build their own from a test database. */
export function compose(env: Env, overrides: { mailer?: Mailer } = {}) {
  const prisma = createPrisma(env.DATABASE_URL);
  const audit = new AuditService(prisma);
  const throttle = new LoginThrottle(prisma);
  const mailer =
    overrides.mailer ??
    (env.SMTP_HOST && env.SMTP_PORT
      ? new SmtpMailer(env.SMTP_HOST, env.SMTP_PORT, env.MAIL_FROM ?? DEV_MAIL_FROM)
      : new UnconfiguredMailer());
  const auth = createAuth({ env, prisma, audit, throttle, mailer });
  const app = createApp({ env, auth, audit, prisma });
  return { app, prisma, auth, audit, throttle, mailer };
}
