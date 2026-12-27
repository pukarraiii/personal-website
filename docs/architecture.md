# Architecture

Source: SRS chapter 17 (informative). Requirements prevail over this file. Items marked *(proposed)* await the owner's confirmation.

## Shape

Three tiers: **web application**, **one modular API server**, **one database**. Not microservices. The web app holds **no business rules** and **never connects to the database**.

```
Browser ──► apps/web (Next.js, Vercel) ──► apps/api (Express, Render SG) ──► PostgreSQL (Neon SG, via Prisma)
                                                 │
                                                 ├─► Vercel Blob (media)
                                                 ├─► Resend (e-mail)
                                                 └─► web /api/revalidate (page refresh after publish)
```

## Components

| Component | Technology / location | Responsibility |
|---|---|---|
| Web application | Next.js + TypeScript on Vercel | Server-prepared public pages, Dashboard screens, search and sharing information |
| API server | Node.js + Express + TypeScript on Render, Singapore *(proposed)* | Business rules, validation, sign-in and access control, data access, timed tasks |
| Sign-in library | Better Auth, inside the API | Passwords, authenticator codes, recovery codes, sessions |
| Database | PostgreSQL on Neon (Singapore) via Prisma | Content, enquiries, settings, accounts, audit |
| File storage | Vercel Blob | Images and documents |
| E-mail | Resend | Notifications and acknowledgements |
| Backups | Scheduled GitHub Actions job; storage provider TBD | Daily encrypted copy of database and files, kept apart from the live system |
| Shared package | TypeScript + Zod (`packages/shared`) | Types and validation used by web and API |

## Repository

One repository: `apps/web`, `apps/api`, `packages/shared`. Inside the API each module has its own folder so one can change without unintended effects on others (NFR-MNT-02).

| API module | SRS features |
|---|---|
| Sign-in and access | AUT, ACC |
| Content and publishing | CNT, PGM, SVM, PRM, PFM, TSM, SEO, SET, plus content shown by HOM, ABT, SVC, PRJ, TST, PGS, NAV, SRC, DSC |
| Media | MED |
| Enquiries | CON, ENQ |
| Notifications | NTF |
| Insight and records | DSH, ANL, AUD |
| Data protection | BKP (export/restore support), privacy retention tasks |

## Main runtime flows

- **Page visit**: browser gets a prepared page from the web app. Already-prepared pages should stay available if the API is briefly unreachable.
- **Publishing**: API saves the change, then asks the web app to refresh the affected content (visible within 60 s, NFR-PER-07).
- **Scheduled publishing**: a timed API task publishes due items and requests a refresh (within 5 minutes of the chosen time, FR-CNT-04).
- **Enquiry**: API validates and **stores before e-mailing**. Failed e-mail is retried (FR-CON-13, FR-NTF-02).
- **Sign-in**: API checks password, then second factor, then issues a secure session cookie for the Owner's domain.
- **Upload**: API checks file type from content, strips location/device data, creates image sizes, stores the result.

## Environments

| Item | Development | Live |
|---|---|---|
| Web | localhost:3000 | `pukarman.com.np` on Vercel (domain TBC, OI-01) |
| API | localhost:4000 | `api.pukarman.com.np` on Render *(proposed)* |
| Database | PostgreSQL in a local Docker container with test data *(changed from the SRS's separate Neon branch; production unchanged)* | Neon production branch |
| Secrets | local env files, never committed | held by hosting providers |

A separate test environment is required before launch (NFR-MNT-04). The API sits on a **subdomain of the Owner's domain** so the session cookie is same-site with the pages. Database, API and server functions go in one region.

## Security and continuity measures

TLS everywhere; security headers; full CSP before launch; access checked in the API on every management action; requests accepted only from the Owner's web origin; rate limits on public functions; all input validated; external services behind their own modules so each can be replaced (IR-07); external uptime monitoring (NFR-REL-04); alert on backup failure (FR-BKP-05); daily backup independent of Neon's short restore history, kept 30 days (FR-BKP-02).

## Decision record

| Decision | Reason |
|---|---|
| Separate Express API | Clear split of screens and rules; ready-made request, cookie and upload handling |
| API on an always-running server *(proposed)* | Timed tasks; uploads up to 15 MB (Vercel Functions cap requests at 4.5 MB by default); Render's free tier sleeps, so a paid service is needed |
| One modular API | One Owner and modest scale do not justify microservices |
| Established sign-in library (Better Auth) | Less security code to write and maintain |
| Own backup task | Neon free plan restores only the last 6 hours |
| Paid Vercel plan for launch *(proposed)* | Free plan is non-commercial only |

## Decisions made for the `professional-app` build (not in the SRS)

**Docker for local development only** (Postgres and a mail catcher via Compose; apps run on the host). Fresh codebase in the same stack as the earlier `website` scaffold (which is reference only), **pnpm** workspaces, REST under `/api/v1`, Vitest + Playwright, ESLint + Prettier, Tailwind v4 + shadcn/ui + React Hook Form + Zod, trunk-based Git with Conventional Commits.

## Still open before launch

Confirm API host and plan costs, choose backup storage and monitoring providers, confirm the domain.
