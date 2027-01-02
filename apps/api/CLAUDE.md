# CLAUDE.md: API server (`apps/api`)

Applies to everything under `apps/api`. Read the root [CLAUDE.md](../../CLAUDE.md) first; this file adds API-specific rules. References: [architecture](../../docs/architecture.md), [requirements](../../docs/requirements.md), [data model](../../docs/data-model.md), [quality & security](../../docs/quality-and-security.md).

## Role

The API owns **all business rules, validation, authentication, authorisation, data access, scheduled tasks and external services**. The web app is a client and has no rules of its own. One modular Express application, not microservices.

## Stack

Node.js ≥ 22.12 · TypeScript (strict, ESM) · Express · Prisma → PostgreSQL (Neon) · Better Auth · Zod (schemas from `@app/shared`) · Vitest + supertest · tsx (dev) · tsup (build) · helmet · express-rate-limit · pino-style structured logging.

Versions are pinned. Check the installed package's docs before using an API from memory (Express 5 and Prisma 7 changed behaviour).

## Folder layout

```
apps/api/
├── prisma/            schema.prisma, migrations/, seed.ts
├── src/
│   ├── server.ts      process start, graceful shutdown, scheduler start
│   ├── app.ts         builds the Express app (no listen), used by tests
│   ├── config/        env.ts (Zod-validated settings, fails fast), constants for *(proposed)* values
│   ├── lib/           prisma client, auth instance, logger, clock, errors
│   ├── middleware/    session, requirePermission, rateLimit, errorHandler, requestId
│   ├── integrations/  blob/, mailer/, backupStorage/   (each behind an interface)
│   ├── jobs/          scheduled tasks: publish due items, retention, e-mail retry
│   └── modules/
│       ├── auth/         AUT, ACC
│       ├── content/      CNT, PGM, SVM, PRM, PFM, TSM, SEO, SET + public read endpoints
│       ├── media/        MED
│       ├── enquiries/    CON, ENQ
│       ├── notifications/ NTF
│       ├── insight/      DSH, ANL, AUD
│       ├── data-protection/ BKP support, PRV, retention
│       └── health/
└── test/              integration tests (supertest), helpers, fixtures
```

Each module contains: `routes.ts` (HTTP only), `service.ts` (rules), `repository.ts` (Prisma queries), `schemas.ts` (only if not shared), `*.test.ts`. A module exports a small public surface from `index.ts`; **other modules import only that**, never another module's repository or internals (NFR-MNT-02).

## Rules for routes, services and data

1. **Thin routes.** Parse → validate with Zod → call service → map to response. No business rules or Prisma calls in a route.
2. **Services enforce the rules** (state transitions, permission, consent, retention). Prisma is used only in repositories.
3. **REST under `/api/v1`**, plural nouns, JSON only. Public endpoints live under `/api/v1/public/*`; management endpoints under `/api/v1/admin/*` and always require a session plus permission.
4. **Deny by default.** A new admin route without `requireSession` + `requirePermission(...)` must fail a test. Unauthenticated access to an admin record returns the same response whether or not it exists (FR-ACC-04).
5. **Validate every request body, query, param and header you use**, even if the web app validated it. Use `.strict()` object schemas so unknown fields are rejected. Never trust client-supplied IDs for ownership, state or role.
6. **One error shape** for every failure: `{ error: { code, message, fieldErrors?, requestId } }`. Messages never leak stack traces, SQL, file paths or whether an account exists (FR-AUT-10). Log the detail, return the safe message.
7. **Pagination, filtering and sorting are explicit** and bounded (max page size). No unbounded `findMany`.
8. **Concurrency:** content updates carry a version/`updatedAt` check; conflicting writes get `409` (FR-CNT-13).
9. **Idempotency:** the enquiry endpoint uses an idempotency key so a double submit creates one enquiry (FR-CON-10).
10. **Dates:** store UTC (`timestamptz`), accept/return ISO 8601, convert for display only. Take time from an injectable clock so tests can control it (DR-03).
11. **Audit:** publish, unpublish, delete, restore, sign-in events, settings and security changes, exports and restores write an audit entry in the same transaction as the change (FR-CNT-14, AUD).
12. **Transactions** wrap multi-step writes (change + version snapshot + audit).

## Authentication and sessions (Better Auth)

- Single Owner, **public sign-up disabled**; the Owner is created by `prisma/seed.ts` from env values. Remove the seed password from `.env` afterwards.
- Password then TOTP, recovery codes, passkeys (confirm OI-10). E-mail is never a second factor. Password rules and lock-out per [requirements](../../docs/requirements.md).
- Cookies: `HttpOnly`, `Secure` in production, `SameSite=Lax` (or stricter), scoped to the Owner's domain. Session: 30 min idle, 12 h max _(proposed, from config)_. Revoke all other sessions on password change or reset.
- CSRF protection on every state-changing admin request; CORS allows **only** the configured web origin(s), with credentials.
- **Re-authentication gate** (fresh sign-in within a short window) on: password, e-mail or factor change, data export, backup restore (FR-AUT-15). Implement once as middleware and reuse.
- Rate-limit sign-in, reset, enquiry, and every public write. Limits come from config.

## Security checklist for every PR touching the API

- [ ] New input validated with a strict Zod schema
- [ ] Permission check present and tested (allowed, denied, unauthenticated)
- [ ] No raw SQL string building; if raw SQL is unavoidable use parameters
- [ ] No secret, token, password or personal data in logs or error bodies
- [ ] Response contains only intended fields (no password verifier, no internal flags)
- [ ] Rate limit considered for any public route
- [ ] Output that may reach HTML is treated as data (enquiry text is plain text only, FR-ENQ-07)
- [ ] Uploads: type from content, size limit, no execution, EXIF stripped, SVG sanitised or rejected (FR-MED-*)

## Enquiries (high-risk, easy to get wrong)

Validate server-side; require explicit un-pre-ticked consent and store notice version, time and source page; screen for spam without a puzzle and **keep** suspected spam in a spam folder; **persist before e-mail**; send owner notification and enquirer acknowledgement (acknowledgement must not repeat the message); retry failed mail ≥ 3 times with increasing delay then mark failed; if persistence fails return an error with direct-contact options, never success. No attachments.

## Publishing and refresh

Publishing saves, then calls the web app's protected refresh endpoint (`/api/revalidate`, shared secret from env, constant-time compare) so pages update within 60 s. A failed refresh must not roll back the publish; retry and log. Scheduled items are published by a job within 5 minutes of the chosen time.

## Environment

`src/config/env.ts` parses and validates `process.env` once at start and **exits with a clear message** if anything is missing or malformed. Every variable appears in `.env.example` with a placeholder and a comment. Never read `process.env` anywhere else.

Expected groups: `DATABASE_URL` (pooled in production) + `DIRECT_URL` (migrations), `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `WEB_ORIGIN`, `REVALIDATE_URL` + `REVALIDATE_SECRET`, `RESEND_API_KEY` + sender address, `BLOB_READ_WRITE_TOKEN`, `OWNER_NAME/EMAIL/PASSWORD` (seed only), and _(proposed)_ tunables for sessions, lock-out and limits.

## Database and migrations

- Local database is the **Docker Postgres** from the root `compose.yaml` (`pnpm db:up`). `DATABASE_URL` and `DIRECT_URL` both point at it in dev; the production Neon URLs are never placed in a local env file.
- Schema changes go through `prisma migrate dev` on the **Docker dev database**; commit the generated migration. **Never edit an applied migration**; add a new one.
- Every table has `createdAt` and `updatedAt` (DR-07). Slugs are unique per content type via composite unique index (DR-01). Use `onDelete` rules deliberately (DR-02). Index foreign keys and every filtered/sorted column.
- Seed and test data are fake. Never copy production data to dev (DR-08).
- Production migrations use `prisma migrate deploy`, run by the Owner or CI, not ad hoc.

## Testing (Vitest + supertest)

- `app.ts` exports the app without listening so tests call it in-process.
- Test against a **real PostgreSQL** (the Docker `db-test` container, in CI a service container), not mocks of Prisma. Tests use their own database name so they never touch dev data. Reset between tests with transactions or truncation.
- Required coverage (NFR-MNT-03): sign-in flow, publish lifecycle (draft → scheduled → published → unpublished → trash → restore), enquiry submission including failure paths, and every permission boundary.
- Fake the mailer, blob store and clock via their interfaces.
- A bug fix starts with a failing test.

## Commands (from repo root)

```powershell
pnpm --filter @app/api dev           # tsx watch, port 4000
pnpm --filter @app/api typecheck
pnpm --filter @app/api test
pnpm --filter @app/api build
pnpm --filter @app/api db:migrate    # Docker dev database only
pnpm --filter @app/api db:seed
```

Health check: `GET /api/v1/health` (no secrets, no internals).

## Do not

- Do not put Prisma, auth logic or rules in the web app.
- Do not add a dependency for something small; justify new packages and check their maintenance and advisories (NFR-SEC-06).
- Do not log request bodies for enquiries, auth or uploads.
- Do not catch and swallow errors; handle or rethrow to the error middleware.
- Do not hardcode proposed limits (session length, lock-out, upload size, retention).
- Do not disable or loosen helmet, CORS, cookie flags or rate limits to get a test to pass.

## Auth slice status

Built and tested (`pnpm --filter @app/api test`):

- Prisma schema and `init` migration: Better Auth tables (user, session, account, verification, twoFactor), `login_throttle`, `audit_entry`. Prisma client is generated into `src/generated/prisma` (git-ignored, regenerated by the `pre*` scripts).
- Better Auth mounted at `/api/v1/auth/*`: e-mail + password, sign-up **disabled**, TOTP + recovery codes, idle-timeout sessions, DB-checked on every request.
- `src/config/policy.ts` holds every *(proposed)* auth number (password length, lock-out, session idle/max, reset-link life, fresh sign-in window).
- Guards in `src/middleware/session.ts`: `requireSession` (401 for none/expired/revoked, 12 h absolute cap, 403 until a second factor is enrolled), `requirePermission`, `requireFreshSignIn` (for custom routes). `requireTrustedOrigin` (`middleware/origin.ts`) refuses state-changing `/admin` requests that do not come from `WEB_ORIGIN` (FR-ACC-05).
- Admin routes: `GET /api/v1/admin/account/me`; sessions (FR-AUT-14): `GET /api/v1/admin/account/sessions`, `POST .../sessions/:id/revoke`, `POST .../sessions/revoke-others` (owner-scoped, never returns the token, no fresh sign-in needed because it only reduces access); `GET /api/v1/admin/audit` with `action`, `outcome`, `from`, `to`, `before`, `limit` filters (needs `audit:read`; read-only, there is no write route, FR-AUD-02).
- Failed sign-ins are counted per e-mail (even unknown ones) and lock after 5 for 15 min; every outcome is audited.
- `pnpm db:seed` creates the one Owner from `OWNER_*` in `apps/api/.env`, refuses to create a second account, and is safe to re-run.

Decisions taken: passkeys deferred (OI-10); password check (FR-AUT-07) is offline: a small hand-picked set plus a bundled list of 1,197 common 12+ character passwords (`modules/auth/common-passwords.ts`, from SecLists, MIT, generated data). A breached-password service could replace it behind `checkPassword`; Better Auth telemetry is off.

Password reset (FR-AUT-11/12) is built: Better Auth's `/request-password-reset` and `/reset-password`, link e-mail and a "password was changed" alert sent through the `Mailer` interface (`src/integrations/mailer`: SMTP for dev/Mailpit, `MemoryMailer` for tests, `UnconfiguredMailer` when no SMTP is set). Sends are not awaited so an unknown address answers as fast as a known one. Requests are limited per IP (`AUTH_POLICY.resetRequest*`, env `RESET_REQUEST_LIMIT`). `advanced.disableOriginCheck` is set to `false` explicitly because Better Auth skips origin checks under `NODE_ENV=test` otherwise. `MAIL_FROM` is a dev placeholder until OI-07 is decided; production refuses to start without `MAIL_FROM` and `SMTP_HOST`. The production mail provider (Resend) is not wired yet.

Fresh sign-in (FR-AUT-15) is enforced for Better Auth's `/change-password`, `/two-factor/enable`, `/two-factor/disable` and `/two-factor/generate-backup-codes` by the `before` hook in `lib/auth.ts` (Better Auth does not do it itself); a stale session gets `403 REAUTHENTICATION_REQUIRED`. `/change-password` always ends the other sessions (FR-AUT-12). The shared rule is `modules/auth/fresh.ts`.

Security alerts (FR-AUT-16) go through `notify()` in `lib/auth.ts`: account lock (only for a real account; the response is identical for an unknown e-mail), password change, authenticator turned on or off, recovery codes replaced, and a sign-in from a new device. A device is the browser and system parsed from the user agent (`modules/auth/device.ts`), compared with earlier `auth.sign_in` audit entries; the first ever sign-in sends nothing. Sends run in the background and are tracked, so tests call `auth.settle()` (done in `resetDatabase`). Each sent alert writes an `auth.alert_sent` audit entry.

Not built yet: `requireFreshSignIn` on export and restore routes (those routes do not exist yet), recovery-code sign-in test, passkeys.

First run on a new machine: `pnpm install`, `pnpm db:up`, copy `apps/api/.env.example` to `apps/api/.env` and set real random secrets, `pnpm db:migrate`, set `OWNER_PASSWORD`, `pnpm db:seed`, remove `OWNER_PASSWORD`, `pnpm dev`. Tests create their own `professional_app_test` database in the same container.

## Content module (Phase 2)

`modules/content/` holds the one lifecycle every content type uses: Draft, Scheduled, Published, Unpublished, Trash (`service.ts` rules, `repository.ts` Prisma only, `routes.ts`, `rules.ts` publish checks). Admin routes under `/api/v1/admin/content` need a session, `content:manage` and the trusted origin; visitors read `/api/v1/public/content/:type[/:slug]` and `/api/v1/public/redirects?path=` (published snapshot only, no draft or internal fields).

- The working copy is `ContentItem.draft`; the live copy is the `ContentVersion` that `publishedVersionId` points at, so editing a published item never changes what visitors see (FR-CNT-02). `publishedSlug` is the address the live copy is served at.
- Every write sends the `revision` it read; a mismatch returns `409 conflict` with `details.currentRevision` (FR-CNT-13). Autosave (`source: "autosave"`) moves only the draft; an explicit save, a publish and a version restore each keep a version (last 20 kept, never the live one).
- Restoring from Trash returns the item to Draft. Changing the slug of a published item and publishing creates a redirect from the old public path; redirects never form chains or loops. The Owner maintains them at `/api/v1/admin/content/redirects` (list, add, delete): a path the site needs, an address a published item uses, an address that already redirects, or a loop is refused; a target that itself redirects is followed to its end. `shared/content.ts` `publicPath()` is the proposed address scheme (the SRS does not name the URLs).
- Each change and its audit entry share one transaction (`AuditService.recordIn`). After commit, `afterCommit(tags)` is called with the cache tags to refresh. In the app that is `RefreshDispatcher.dispatch` (`integrations/revalidator/`): it posts `{ tags }` to the web app's `/api/revalidate` with `Authorization: Bearer REVALIDATE_SECRET` through the `Revalidator` interface (`HttpRevalidator`; `MemoryRevalidator` in tests; `UnconfiguredRevalidator` warns once when `REVALIDATE_URL` is unset in development, and production refuses to start without it). It runs in the background, retries after 1 s, 5 s and 30 s, logs when it gives up, and never delays or undoes the publish. Tests wait with `refresh.settle()` (done in `resetDatabase`). The retry is in memory: a refresh lost with the process is healed by the time-based fallback the public pages get in Phase 5.
- `jobs/scheduler.ts` (started only by `server.ts`, every minute): `ContentService.publishDue()` publishes scheduled items whose time has come (each item locked with `FOR UPDATE SKIP LOCKED` and re-checked, so overlapping runs publish once; an item that is no longer complete goes back to Draft with a `content.schedule_failed` audit entry) and `purgeTrash()` removes items in Trash for 30 days or more (their versions go with them). System actions are audited with no actor. Tests call `scheduler.runOnce()` with a `FakeClock`.
- Time comes from `lib/clock.ts` (`Clock`); tests use `FakeClock` in `test/helpers.ts`. Errors thrown as `AppError` (`lib/errors.ts`) become the one error shape.
- Each content type's own fields and publish checks are added to `rules.ts` with its editor (Phase 4).

## Overview module (Phase 2)

`modules/insight/` answers `GET /api/v1/admin/overview` (FR-DSH-02, FR-DSH-05). Each part is included only when the role holds its permission: content counts and the next scheduled items need `content:manage`; alerts come from `AlertSource`s, each declaring the permission it needs (deny by default; a role with neither gets `{}`). An alert is a stable id plus facts (`severity`, `count`, `since`, `latestAt`), never prose and never personal detail: the web app turns them into words. The only source today is `securityAlertSource` (failed sign-ins, failed codes, locks and new-device sign-ins in the last `AUTH_POLICY.securityAlertWindowDays` days, counted from the audit log). Phases 3, 6 and 8 add storage, failed e-mail and failed backup by passing another source to `OverviewService` in `composition.ts`. `GET /api/v1/admin/account/me` also returns the session numbers the Dashboard needs (`session.idleSeconds`, `warnBeforeSeconds`, `refreshEverySeconds`, all from `AUTH_POLICY`), so the web app holds none.

## Content types, taxonomy and menus (Phase 4)

- **Fields live in `packages/shared/src/fields/`**, one strict schema per type (`draftFieldsSchemaFor`). The API parses the working copy on create and update (types and limits; a draft may be incomplete) and stores the cleaned result; `typeProblems` adds the required fields and cross-field rules at publish, and `referenceProblems` checks that categories, tags and related items still exist. To add a field: add it to the schema, to `typeProblems` if it is required, and to `publicFields` if visitors must not see it.
- **Rich text is never trusted.** `sanitizeRichText` rebuilds every document from an allowlist; a change to it needs a new case in `richtext.test.ts` first.
- **Testimonial permission**: a save that flips `permission` from true to false unpublishes (or unschedules) the item in the same transaction (FR-TSM-04).
- **The Home page** is the `system` item with slug `home`; `ensureHome()` runs at start-up. It cannot be trashed, unpublished, duplicated or re-addressed.
- **Taxonomy and menus** are their own modules (`modules/taxonomy`, `modules/menus`); taxonomy reaches into content only through the `ContentPort` given in `composition.ts`.

## Media module (Phase 3)

`modules/media/` is the library: upload, check, clean, resize, store, find, replace, delete, track use. Rules that must not be weakened:

- **The type is decided from the bytes** (`inspect.ts`, `file-type`), never the name or the type the browser sent. SVG has no signature, so it is routed by its `<svg` root and the sanitiser decides.
- **Nothing is stored as received.** Pictures are decoded and re-encoded by `sharp` (`images.ts`), which drops EXIF, GPS and device data after applying the rotation; a pixel limit stops decompression bombs. Each picture is kept as a cleaned copy in its own format plus WebP sizes (320 to 1920, never larger than the original). An animated GIF is kept as a cleaned GIF.
- **SVG is rebuilt from an allowlist** (`svg.ts`, htmlparser2 in XML mode): only listed elements and attributes are written, values are checked, scripts, `foreignObject`, handlers, external references and `href`s other than `#id` never reach the output; DOCTYPE and unparseable or over-large files are refused. When changing it, add the attack to the corpus in `test/media-pipeline.test.ts` first.
- **PDFs** are checked for scripts and launch/embed actions (`pdf.ts`) and never opened by the server. Known limit: a token hidden inside a compressed stream is not seen.
- **Storage is behind `BlobStore`** (`integrations/blob/`): Vercel Blob in production (`BLOB_READ_WRITE_TOKEN`, required), memory in tests, a local folder in development (`.uploads`, git-ignored, served at `/media-files` with `nosniff` and a locked-down policy; never active in production).
- **Store first, then save the row**; if saving fails the stored files are removed, if storing fails nothing is saved and the answer is `503 storage_unavailable`. Old files after a replace or delete are removed in the background (`BackgroundJobs`, awaited by `media.jobs.settle()` in tests and on shutdown).
- **Use is tracked** through `MediaUsageSource`s registered in `composition.ts` (content draft and live copy, settings). A new feature that stores a `{ "mediaId" }` reference must be found by one of them, or deleting would silently break it.
- Audit entries (`media.uploaded|replaced|updated|deleted`) hold the kind and type, never the file name. Numbers (limits, widths, quality, concurrency, storage allowance) are in `config/media.ts`.

## Settings module (Phase 2)

`modules/settings/` stores one JSON value per key in `site_setting`: `site`, `theme`, `contact`, `locale` (more arrive with the features that use them). Each key has its own strict schema and default in `packages/shared/src/settings.ts`; the API re-validates every `PUT /api/v1/admin/settings/:key` (permission `settings:manage`, trusted origin) and answers with the saved value and any contrast warnings (a warning never blocks, FR-SET-07). `GET /api/v1/admin/settings` returns every setting with its default where nothing is saved; a stored value that no longer fits its schema shows the default instead of failing the page. `GET /api/v1/public/settings` (no session) returns only the keys listed in `PUBLIC_SETTING_KEYS`, so a new private key stays private until someone lists it. A save writes an audit entry with the **key name only, never the value**, in the same transaction, then asks the web app to refresh the `settings` tag. Colours, contact details and links default to empty: the Owner supplies them (OI-02, BR-07).
