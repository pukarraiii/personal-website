# CLAUDE.md: Tarakhuk Pukar professional website + CMS

Main guide for the whole product. Sub-guides load automatically when you work in their folder:

- [apps/api/CLAUDE.md](apps/api/CLAUDE.md): Express API server
- [apps/web/CLAUDE.md](apps/web/CLAUDE.md): Next.js web application
- [packages/CLAUDE.md](packages/CLAUDE.md): monorepo tooling and the shared package

Reference definitions (read the one for your task; do not paste them here):

| File                                                         | Contents                                                                                                     |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| [docs/product.md](docs/product.md)                           | Scope, user classes, business rules BR-01..09, site map, brand                                               |
| [docs/architecture.md](docs/architecture.md)                 | Components, modules, runtime flows, environments, decisions                                                  |
| [docs/requirements.md](docs/requirements.md)                 | Module codes, auth, content, enquiry, media, privacy rules                                                   |
| [docs/data-model.md](docs/data-model.md)                     | Entities, integrity rules DR-01..09, retention periods                                                       |
| [docs/quality-and-security.md](docs/quality-and-security.md) | NFR targets, OWASP/WCAG, compliance, open items OI-01..10                                                    |
| [docs/srs-change-notes.md](docs/srs-change-notes.md)         | Deviations from the SRS and their approval status (SCN-01, SCN-02 approved). Add a row for any new deviation |

The full source of truth is `../requrement-document/SRS Dynamic Personal Professional Website with CMS.docx` (TP-SRS-001 v1.1, draft). **If a requirement and these docs disagree, the SRS wins. Say so instead of silently choosing.**

## What we are building

A **single-owner** personal-brand website with a CMS. Two parts: a **Public Website** (Home, About, Services, Portfolio, Testimonials, Contact, legal and custom pages) and a protected **Administration Dashboard** where the Owner (Tarakhuk Pukar) manages content, media, enquiries, settings, analytics, audit and backups. Nepal first, English only in v1.0 but **translation-ready**. Visitors need no account.

Not in v1.0: payments, store, blog, booking, Nepali UI, visitor accounts/client portal, multi-tenant, native apps, Editor role. Do not build them, and do not let other work depend on them. Could-haves (site search, light/dark, search-tool verification values, report export) wait for 1.x.

## Architecture in one screen

Three tiers: `apps/web` (Next.js on Vercel) → `apps/api` (one modular Express server on Render, Singapore) → PostgreSQL (Neon, Singapore, via Prisma). Shared Zod schemas and types live in `packages/shared`. Better Auth runs inside the API. Files go to Vercel Blob, e-mail via Resend, daily backups via a scheduled GitHub Actions job.

**Hard boundaries**

- The web app holds **no business rules** and **never touches the database**. It calls the API.
- The API is **one modular app**, not microservices. One folder per module; modules do not reach into each other's internals.
- External services (Blob, Resend, backup storage) sit behind our own module interface so each can be swapped (IR-07).
- API runs on a **subdomain of the Owner's domain** so the session cookie is same-site with the pages.

Details: [docs/architecture.md](docs/architecture.md).

## Repository layout (target)

```
professional-app/
├── CLAUDE.md                  this file
├── docs/                      reference definitions (above)
├── apps/
│   ├── api/                   Express + Prisma + Better Auth  (own CLAUDE.md)
│   └── web/                   Next.js App Router + Tailwind    (own CLAUDE.md)
├── packages/
│   └── shared/                Zod schemas, types, constants    (see packages/CLAUDE.md)
├── .github/workflows/         CI, nightly backup
├── compose.yaml               local Postgres + mail catcher (dev only)
├── package.json, pnpm-workspace.yaml, tsconfig.base.json, eslint/prettier config
```

Do not create files outside this layout without a reason. The earlier `../website` folder is a **reference scaffold only**; copy ideas, never edit it.

## Tech decisions (confirmed by the owner)

| Area            | Choice                                                                                        |
| --------------- | --------------------------------------------------------------------------------------------- |
| Language        | TypeScript, strict, everywhere                                                                |
| Runtime         | Node.js ≥ 22.12                                                                               |
| Package manager | **pnpm** workspaces (never use npm or yarn here)                                              |
| Web             | Next.js (App Router), React, Tailwind CSS v4, shadcn/ui, React Hook Form + Zod                |
| API             | Express, REST under `/api/v1`, Zod validation, module folders                                 |
| Auth            | Better Auth in the API                                                                        |
| DB              | PostgreSQL via Prisma. Neon in production; **PostgreSQL in Docker for local dev and tests**   |
| Local dev infra | Docker Compose (`compose.yaml`): Postgres, mail catcher. Apps run on the host with `pnpm dev` |
| Tests           | Vitest (unit/API, supertest), Playwright (end-to-end + accessibility)                         |
| Lint/format     | ESLint + Prettier                                                                             |
| Git             | Trunk-based, Conventional Commits, PR per change                                              |

Pin exact versions for security-relevant packages (auth, ORM, framework). Versions in the old scaffold (Next 16, Prisma 7, Better Auth 1.7) **may differ from your training data**: read the installed package's own docs before using an API you are unsure of.

## Non-negotiable rules

1. **Requirements first.** Before building a feature, find its FR/NFR/BR IDs in the SRS. Put the IDs in code comments only where they explain a non-obvious rule, and in commit/PR text always.
2. **Business rules are enforced in the API**, never only in the UI (FR-ACC-02). Deny by default.
3. **Validate all input, encode all output** (NFR-SEC-03). One Zod schema in `packages/shared` is used by both sides; the API re-validates every request.
4. **No secrets in code, logs, pages or commits.** Env files are never committed; every variable has an entry in `.env.example` with a placeholder (NFR-SEC-05).
5. **Never invent content that the Owner must supply**: testimonials, ratings, statistics, credentials, client names, prices, legal text, logo, palette (BR-07, OI-02, OI-03). Use clearly marked placeholders that cannot ship silently.
6. **Privacy by design.** Collect only what is needed. Never add fields for caste, ethnicity, religion, political opinion, health, sexual orientation or government ID numbers (FR-PRV-01). No non-essential cookie or tracker before consent (FR-PRV-06).
7. **Accessibility is a requirement, not polish**: WCAG 2.2 AA on both the public site and Dashboard. Mobile-first from 320 px. Honour reduced motion.
8. **User-facing text lives in message catalogs / constants, not buried in logic** (NFR-INT-05). Dates are stored in UTC, shown in `Asia/Kathmandu` by default (DR-03). Text is Unicode (DR-04).
9. **Unconfirmed numbers are config, not literals.** Anything marked _(proposed)_ in the SRS (session lengths, lock-out counts, retention periods, upload limits) goes in one named config location.
10. **Confirmation before** an action that publishes, deletes or exports personal information (NFR-SAF-01). Sensitive actions need a fresh sign-in (FR-AUT-15).
11. **Store first, notify second.** Enquiries are persisted before any e-mail; a failed e-mail never loses data or reports false success.
12. **Do not add scope.** Anything outside v1.0 goes to the later-candidates list, not into the code (RSK-08).

## Open items that block or shape work

Domain (OI-01), brand assets (OI-02), services list and prices (OI-03), confirmation of every _(proposed)_ number (OI-04), retention with a legal adviser (OI-05), profile sections (OI-06), notification sender (OI-07), passkeys at launch (OI-10). Full list in [docs/quality-and-security.md](docs/quality-and-security.md). **Do not guess these. Use a named placeholder or config value and tell the Owner.**

## Working agreements for Claude

- **Plan before big changes.** For anything touching more than one module or app, state the plan and the SRS IDs it serves, then wait for a yes.
- **Ask when a requirement is ambiguous** or when the SRS and the code disagree; do not pick silently.
- Make the smallest change that solves the task. No drive-by refactors, no unused abstractions, no speculative features.
- Keep one concern per change so each can be a single PR.
- **Git:** work on a short-lived branch, never commit directly to `main`. Use Conventional Commits (`feat(api): …`, `fix(web): …`, `docs: …`, `chore: …`) with requirement IDs in the body (e.g. `Refs FR-AUT-09`). **Never commit, push, open a PR, merge or force-push unless the Owner asks.** Never commit `.env*` files.
- **Verify before saying "done":** run the checks below and report real results. If something fails or was skipped, say so.
- Do not delete data, migrations, or user files without asking. Migrations are append-only once applied to a shared database.
- Never run destructive database commands (`migrate reset`, `db push --force-reset`, drops) against anything but a throwaway local branch, and never against the production Neon branch.
- Do not weaken a security control (headers, rate limit, session lifetime, cookie flags, CORS) to make something work. Ask instead.

## Commands (once the workspace exists; run from the repo root)

```powershell
pnpm install
pnpm db:up                     # docker compose up -d db mail  (start local Postgres + mail catcher)
pnpm db:down                   # docker compose stop (keeps data)
pnpm dev                       # web (3000) + api (4000); needs db:up first
pnpm typecheck                 # all packages
pnpm lint
pnpm test                      # Vitest, all packages
pnpm test:e2e                  # Playwright + axe; needs db:up; starts its own API (4100) and web (3100) on the _e2e database
pnpm build
pnpm db:migrate                # api: prisma migrate dev
pnpm db:seed                   # api: creates the Owner from env (then remove the password from .env)
pnpm --filter @app/api <cmd>   # one package
```

Definition of done for any change: `pnpm typecheck && pnpm lint && pnpm test` pass; new behaviour has a test; relevant docs updated; no new secret or TODO without an owner-visible note.

## Environments

|      | Development                                                               | Live                                         |
| ---- | ------------------------------------------------------------------------- | -------------------------------------------- |
| Web  | localhost:3000                                                            | `pukarman.com.np` (TBC) on Vercel            |
| API  | localhost:4000                                                            | `api.pukarman.com.np` on Render _(proposed)_ |
| DB   | **Postgres container** from `compose.yaml` (named volume, test data only) | Neon production branch                       |
| Mail | Mail-catcher container (e.g. Mailpit); never real sending in dev          | Resend                                       |

Real enquiry data must never appear in development or test (DR-08).

### Docker (local development only)

Docker replaces the Neon dev branch locally. **Production is unchanged**: Vercel, Render, Neon. Do not write production Dockerfiles or deployment config unless the Owner changes this decision.

- `compose.yaml` at the repo root defines `db` (PostgreSQL, same major version as Neon), `mail` (catcher) and, if used, a separate `db-test` for automated tests. Ports bind to `127.0.0.1` only. Data lives in named volumes.
- Credentials in compose are **dev-only throwaway values** read from a git-ignored `.env`, with a committed `.env.example`. Never reuse a production secret or URL locally.
- Never point local code at the production Neon database. `migrate reset` and similar are allowed only against the Docker dev or test database.
- Do not add containers for web and api unless asked; `pnpm dev` runs them on the host.
- Do not run `docker compose down -v` (deletes the data volume) or prune volumes without asking.

## Where to start (suggested build order, confirm with the Owner before beginning)

1. Workspace scaffold, CI, env validation, health check.
2. Authentication and access (AUT, ACC, AUD): highest security risk, everything else depends on it.
3. Content model + lifecycle + media (CNT, MED).
4. Public pages and SEO (HOM … DSC), then enquiries and notifications (CON, ENQ, NTF).
5. Settings, analytics, privacy tasks, backup/export, hardening, launch checklist.

**Status:** step 1 (scaffold) is done. Step 2 (authentication and access) is in progress: the API slice is built (Prisma + Docker database, Better Auth with password + authenticator code, owner seed, session and permission guards, audit log, tests). The web sign-in, authenticator-code, recovery-code and authenticator set-up screens are built (`apps/web`, routes `/sign-in`, `/sign-in/verify`, `/setup-authenticator`, `/admin`). Password reset, fresh sign-in for sensitive changes, session list, security alert e-mails, Account Settings, the audit log screen and Playwright end-to-end plus axe tests are built (Phase 1 of the delivery plan). What is left in step 2: passkeys (deferred, needs the Owner's written agreement, OI-10), the 12-month audit retention job (with the retention tasks), and a real mail provider and sender (OI-07). Requirement-by-requirement proof is in [docs/coverage.md](docs/coverage.md). See [apps/api/CLAUDE.md](apps/api/CLAUDE.md) "Auth slice status".

**Install note:** pnpm uses a project-local store (`storeDir: .pnpm-store` in `pnpm-workspace.yaml`, git-ignored) because the global pnpm store on this machine held blank files after an interrupted install. Do not delete the user's global store.
