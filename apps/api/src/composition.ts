import path from "node:path";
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
import { MenuRepository, MenuService } from "./modules/menus/index.js";
import { TaxonomyRepository, TaxonomyService } from "./modules/taxonomy/index.js";
import { MemoryBlobStore, type BlobStore } from "./integrations/blob/blob-store.js";
import { LocalBlobStore } from "./integrations/blob/local.js";
import { VercelBlobStore } from "./integrations/blob/vercel.js";
import { OverviewService, securityAlertSource } from "./modules/insight/index.js";
import {
  MediaRepository,
  MediaService,
  storageAlertSource,
  type MediaUsageSource,
} from "./modules/media/index.js";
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
    blob?: BlobStore;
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
  const blob =
    overrides.blob ??
    (env.BLOB_READ_WRITE_TOKEN
      ? new VercelBlobStore(env.BLOB_READ_WRITE_TOKEN)
      : env.NODE_ENV === "test"
        ? new MemoryBlobStore()
        : new LocalBlobStore(
            path.resolve(env.MEDIA_LOCAL_DIR ?? ".uploads"),
            `${env.BETTER_AUTH_URL.replace(/\/$/, "")}/media-files`,
          ));
  const usage: MediaUsageSource[] = [];
  const media = new MediaService({
    repo: new MediaRepository(prisma),
    audit,
    blob,
    usage,
    afterCommit: overrides.afterCommit ?? refresh.dispatch,
  });
  const content = new ContentService({
    repo: new ContentRepository(prisma),
    audit,
    clock,
    afterCommit: overrides.afterCommit ?? refresh.dispatch,
    mediaStatus: (ids) => media.readiness(ids),
  });
  const settings = new SettingsService({
    repo: new SettingsRepository(prisma),
    audit,
    media: { readiness: (ids) => media.readiness(ids), findPublic: (id) => media.findPublic(id) },
    afterCommit: overrides.afterCommit ?? refresh.dispatch,
  });
  usage.push({ find: (id) => content.mediaUsage(id) }, { find: (id) => settings.mediaUsage(id) });
  const taxonomy = new TaxonomyService({
    repo: new TaxonomyRepository(prisma),
    audit,
    content: {
      projectsUsing: (field, id) => content.projectsUsing(field, id),
      rewriteTaxonomy: (tx, field, from, to) => content.rewriteTaxonomy(tx, field, from, to),
      refresh: (tags) => content.refresh(tags),
      publishedProjectCount: (field, id) => content.publishedProjectCount(field, id),
    },
  });
  const menus = new MenuService({
    repo: new MenuRepository(prisma),
    audit,
    afterCommit: overrides.afterCommit ?? refresh.dispatch,
  });
  const overview = new OverviewService({
    content,
    sources: [securityAlertSource(audit, clock), storageAlertSource(media, clock)],
  });
  const scheduler = new Scheduler(content);
  const app = createApp({
    env,
    auth,
    audit,
    prisma,
    content,
    settings,
    overview,
    media,
    taxonomy,
    menus,
    mediaFiles: blob instanceof LocalBlobStore ? { directory: blob.directory } : undefined,
  });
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
    media,
    taxonomy,
    menus,
    blob,
    clock,
    refresh,
    scheduler,
  };
}
