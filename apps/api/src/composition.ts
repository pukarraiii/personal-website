import type { Env } from "./config/env.js";
import { createAuth } from "./lib/auth.js";
import { createPrisma } from "./lib/prisma.js";
import { createApp } from "./app.js";
import { AuditService } from "./modules/audit/service.js";
import { LoginThrottle } from "./modules/auth/throttle.js";
import { systemClock, type Clock } from "./lib/clock.js";
import { Scheduler } from "./jobs/scheduler.js";
import {
  RefreshDispatcher,
  DEFAULT_RETRY_DELAYS_MS,
} from "./integrations/revalidator/dispatcher.js";
import {
  HttpRevalidator,
  UnconfiguredRevalidator,
  type Revalidator,
} from "./integrations/revalidator/revalidator.js";
import { ContentRepository, ContentService } from "./modules/content/index.js";
import { OverviewService, securityAlertSource } from "./modules/insight/index.js";
import { SettingsRepository, SettingsService } from "./modules/settings/index.js";
import { DEV_MAIL_FROM } from "./config/env.js";
import { UnconfiguredMailer, type Mailer } from "./integrations/mailer/mailer.js";
import { SmtpMailer } from "./integrations/mailer/smtp.js";

/** Wires the real dependencies. Tests build their own from a test database. */
export function compose(
  env: Env,
  overrides: {
    mailer?: Mailer;
    clock?: Clock;
    revalidator?: Revalidator;
    /** Waits between refresh retries; tests pass short ones. */
    refreshDelaysMs?: number[];
    afterCommit?: (tags: string[]) => void;
  } = {},
) {
  const prisma = createPrisma(env.DATABASE_URL);
  const audit = new AuditService(prisma);
  const throttle = new LoginThrottle(prisma);
  const mailer =
    overrides.mailer ??
    (env.SMTP_HOST && env.SMTP_PORT
      ? new SmtpMailer(env.SMTP_HOST, env.SMTP_PORT, env.MAIL_FROM ?? DEV_MAIL_FROM)
      : new UnconfiguredMailer());
  const auth = createAuth({ env, prisma, audit, throttle, mailer });
  const clock = overrides.clock ?? systemClock;
  const revalidator =
    overrides.revalidator ??
    (env.REVALIDATE_URL
      ? new HttpRevalidator(env.REVALIDATE_URL, env.REVALIDATE_SECRET)
      : new UnconfiguredRevalidator());
  const refresh = new RefreshDispatcher(
    revalidator,
    overrides.refreshDelaysMs ?? DEFAULT_RETRY_DELAYS_MS,
  );
  const content = new ContentService({
    repo: new ContentRepository(prisma),
    audit,
    clock,
    afterCommit: overrides.afterCommit ?? refresh.dispatch,
  });
  const settings = new SettingsService({
    repo: new SettingsRepository(prisma),
    audit,
    afterCommit: overrides.afterCommit ?? refresh.dispatch,
  });
  const overview = new OverviewService({ content, sources: [securityAlertSource(audit, clock)] });
  const scheduler = new Scheduler(content);
  const app = createApp({ env, auth, audit, prisma, content, settings, overview });
  return {
    app,
    prisma,
    auth,
    audit,
    throttle,
    mailer,
    content,
    settings,
    overview,
    clock,
    refresh,
    scheduler,
  };
}
