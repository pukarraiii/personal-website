# CLAUDE.md: Monorepo and shared package (`packages/`)

Applies to workspace-wide tooling and to `packages/shared`. Read the root [CLAUDE.md](../CLAUDE.md) first. Rules for the apps are in [apps/api](../apps/api/CLAUDE.md) and [apps/web](../apps/web/CLAUDE.md).

## Workspace

- **pnpm** workspaces. `pnpm-workspace.yaml` lists `apps/*` and `packages/*`. Never run `npm install` or `yarn` (would create a second lockfile). Commit `pnpm-lock.yaml`.
- Node ≥ 22.12, pinned in `.nvmrc` and `engines`; pnpm pinned via `packageManager` in the root `package.json`.
- Package names: `@app/shared`, `@app/api`, `@app/web`. Internal deps use `workspace:*`.
- Root `package.json` holds only scripts and dev tooling shared by all (TypeScript, ESLint, Prettier, concurrently, Vitest, Playwright). App-specific dependencies go in the app that uses them.
- Prefer exact versions for security-critical packages (framework, ORM, auth). Run `pnpm audit` in CI and review advisories (NFR-SEC-06). Critical fixes within 7 days, high within 30 _(proposed)_.
- Add a dependency only with a reason; check maintenance, size and advisories first.

## Root scripts (keep these names stable)

| Script                                            | Does                                                                 |
| ------------------------------------------------- | -------------------------------------------------------------------- |
| `pnpm dev`                                        | web + api together                                                   |
| `pnpm build`                                      | shared → api → web, in that order                                    |
| `pnpm typecheck`                                  | every package                                                        |
| `pnpm lint` / `pnpm format` / `pnpm format:check` | ESLint / Prettier                                                    |
| `pnpm test`                                       | Vitest in every package                                              |
| `pnpm test:e2e`                                   | Playwright                                                           |
| `pnpm db:up` / `db:down`                          | start / stop local Docker Postgres and mail catcher (`compose.yaml`) |
| `pnpm db:generate` `db:migrate` `db:seed`         | delegate to `@app/api`                                               |

## Shared tooling config (single source)

- `tsconfig.base.json` at the root: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` where practical, `moduleResolution: Bundler`/`NodeNext` as each app needs. Packages extend it.
- One ESLint flat config and one Prettier config at the root; apps extend, never fork the rules. `.editorconfig` (LF, UTF-8, 2 spaces) and `.gitattributes` (`* text=auto eol=lf`) at the root.
- `.gitignore` covers `node_modules`, build output, `.env*` (but not `.env.example`), coverage, Playwright reports, `.next`.

## CI (`.github/workflows/`)

- **ci.yml** on every PR and push to `main`: install with the frozen lockfile → typecheck → lint → test (with a PostgreSQL service) → build. E2E on PRs touching web or API. Fail on audit severity above the agreed threshold.
- **backup.yml** (scheduled, daily): encrypted copy of database and files to storage kept apart from live; alerts on failure (FR-BKP-01/02/05). Secrets only from repository secrets, never in the file. Build this later; do not stub fake success.
- Pin third-party actions to a version or SHA. Give workflows least-privilege `permissions`.

## Git workflow

- **Trunk-based.** `main` is always releasable. Short-lived branches `feat/…`, `fix/…`, `docs/…`, `chore/…`; one concern per PR; squash-merge.
- **Conventional Commits** with scope = `api`, `web`, `shared`, `ci`, `docs`, `deps`; reference requirement IDs in the body (`Refs FR-CNT-04`).
- **Claude never commits, pushes, opens or merges a PR unless the Owner asks.** Never force-push `main`. Never commit `.env*`, backups, exports or real enquiry data.

## The shared package (`packages/shared`)

**Purpose:** the single definition of data shapes and validation used by both web and API: Zod schemas, inferred TypeScript types, enums, constants, and pure helpers.

```
packages/shared/
├── src/
│   ├── index.ts            public exports only
│   ├── schemas/            Zod schemas by domain: auth, content, media, enquiry, settings, common
│   ├── enums.ts            ContentState, EnquiryStatus, ContentType, …
│   ├── constants.ts        shared limits and named defaults (all *(proposed)* values sourced here or from API config)
│   ├── errors.ts           error codes and the API error shape
│   └── time.ts             site time zone constant, pure date helpers (no Date mutation)
└── package.json, tsconfig.json
```

Rules:

1. **Pure and dependency-light.** Only `zod` (and types). No Node-only or browser-only APIs, no Prisma, no React, no I/O, no env access. It must run in both Node and the browser.
2. **Schemas are the contract.** Infer types with `z.infer`; never hand-write a type that duplicates a schema. Export schema and type together.
3. **Strict objects** (`.strict()`) for input schemas so unknown fields are rejected.
4. **Enums mirror the SRS exactly**: content states `Draft, Scheduled, Published, Unpublished, Trash`; enquiry statuses `New, In progress, Replied, Closed, Spam, Archived`. Keep Prisma enums in sync and add a test that fails when they drift.
5. **Messages are codes, not prose.** Validation failures return stable codes; the web app turns them into plain English through its message catalog (translation-ready).
6. **No secrets, no environment-specific values, no URLs.**
7. **Breaking a schema breaks both apps.** Change schemas deliberately, update both sides in the same change, and run `pnpm typecheck && pnpm test` at the root before reporting done.
8. Build output (`dist/`) is generated; consumers import from the package entry. Do not deep-import `src/...` paths from apps.
9. Unit-test every non-trivial schema: valid, invalid, boundary and unknown-field cases (for example password length 11/12/64/65+, slug rules, consent required, no sensitive-field names on the enquiry form).

## Do not

- Do not create a `packages/*` library for code used in one place; keep it in the app.
- Do not let `apps/web` import from `apps/api` or the reverse; the only shared code path is `@app/shared`.
- Do not add circular package dependencies.
- Do not commit generated files (`dist`, Prisma client output, `.next`).
