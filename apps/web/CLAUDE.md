# CLAUDE.md: Web application (`apps/web`)

Applies to everything under `apps/web`. Read the root [CLAUDE.md](../../CLAUDE.md) first. References: [product & brand](../../docs/product.md), [requirements](../../docs/requirements.md), [quality & accessibility](../../docs/quality-and-security.md), [architecture](../../docs/architecture.md).

## Content editors (Phase 4)

`/admin/content/[type]` (list) and `/admin/content/[type]/[id]` (editor, with `/preview`). `ContentEditor` is the one frame every type uses: title and address, autosave (short pause after typing, never more than 30 s), Save (makes a version), Publish, Schedule in Nepal time, Versions, Trash, and the conflict dialog. A type's own fields are a component registered in `components/admin/content/editors.tsx` (client) **and** the type added to `EDITABLE_TYPES` in `lib/content.ts` (server-safe: a server page cannot read a client module's exports). Rich text goes through `RichTextEditor` (Tiptap, same allowlist as the API) and is shown with `RichTextView` (React elements only; never `dangerouslySetInnerHTML`). Pictures are stored as `{ "mediaId" }`; unpublishable problems come back from the API by field and are shown by `ProblemsPanel` from the catalog in `messages.content`.

### Profile, Home page and menus (Phase 4, PR E)

`/admin/profile` (`components/admin/profile/profile-manager.tsx`): entries by kind, add, reorder within a kind (sends the whole list to `/content/reorder`), and a box per section saved to the `profile` setting. Entries open in the shared editor (`/admin/content/profile-entry/[id]`, fields in `fields/profile-fields.tsx`); `/admin/content/profile-entry` redirects to the Profile screen. `/admin/home` opens the locked Home page item; the PAGE editor shows `HomeFields` when `item.system` is true (`FieldsProps.item`), with the "will not appear" list computed by `sectionsNotAppearing`. A custom page shows `PageMenuPlaces`. `/admin/menus` is `menus/menu-manager.tsx`.

### Search and sharing, redirects (Phase 4, PR F)

`fields/seo-fields.tsx` (`SeoFields`) is added below the fields of services, projects, custom pages and the Home page in `editors.tsx`: title, description, picture, "do not list" box, previews, and `seoWarnings()` advice (never a block). `/admin/redirects` is `redirects/redirect-manager.tsx`; the API explains each refusal by code and the screen shows it next to the field.

## Public website frame (Phase 5, PR B)

How a public page reads data: `lib/api/public.ts` is the only reader (server-only). Each call is `fetch` with `next: { tags, revalidate }`, tags equal to what the API refreshes (`content`, `content:{type}`, `content:{type}:{slug}`, `settings`, `menus`, `media`, `taxonomy`) and a fallback lifetime of `PUBLIC_REVALIDATE_SECONDS` (default 60) in case a refresh call is lost. This is the previous caching model on purpose: Cache Components would remove `dynamic = "force-dynamic"`, which every Dashboard page uses. `loadSite()` (`lib/public-site.ts`) gives the header, footer and metadata their data and calls `connection()`, so nothing is prepared at build time when the API is not running; if the API is down the frame shows the site name and a home link instead of failing. Pages without the API answer for a moment keep serving what is cached.

`PublicShell` is async (loads the site once), `SiteHeader`/`SiteFooter` take the result as `site`. `PrimaryNav` is the only client piece of the frame (current page, collapse button). `proxy.ts` answers maintenance mode (503, page at `/maintenance`); it fails open. `lib/seo.ts` builds metadata and JSON-LD (`JsonLd` escapes `<`), `sitemap.ts` and `robots.ts` are generated. `notFoundOrRedirect(path)` asks the API for a former address and sends a 301, else 404 (DSC-08). `components/rich-text/RichTextView` is shared by the Dashboard preview and the public pages.

End-to-end: the test API is given `REVALIDATE_URL`, so a change the Owner makes must show on the public page at once (`PUBLIC_REVALIDATE_SECONDS` is 3600 in the test web app, so the fallback cannot hide a broken refresh). Emptying the database does not refresh the web app's cache: a spec that reads public pages calls `clearPublicCache()` after `resetOwner()`.

## Media library (Phase 3)

`/admin/media` (list, upload, search, storage meter) and `/admin/media/[id]` (details, where used, Replace file, Delete with a confirmation naming the item) in `components/admin/media/`. `MediaPicker` and `MediaField` are the reusable way to choose a picture (General Settings now, content editors in Phase 4): pictures without alternative text are shown but cannot be chosen. Refusal messages come from the API (`refusalText`), which owns the rules. Images load straight from the storage provider with `<img>`; the list shows the smallest size. No design exists for these screens yet, so they reuse the existing Admin components and tokens (`styles/media.css`); design input requested from the Owner.

## Role

Renders the **Public Website** (server-prepared, fast, indexable) and the **Administration Dashboard**. It holds **no business rules** and **never connects to the database**; every read and write that matters goes through the API. Validation here is for user experience; the API is the authority.

## Stack

Next.js (App Router) · React · TypeScript strict · Tailwind CSS v4 · shadcn/ui (Radix-based) · React Hook Form + Zod resolvers (schemas from `@app/shared`) · Vitest + Testing Library · Playwright (+ axe for accessibility) · ESLint + Prettier.

> **This is not the Next.js you may remember.** The scaffold's `AGENTS.md` warns that this Next.js version has breaking changes. Before writing routing, caching, data-fetching or config code, read the relevant guide in `node_modules/next/dist/docs/` and heed deprecation notices. Keep the `AGENTS.md` block that `next dev` generates.

## Folder layout

```
apps/web/
├── src/
│   ├── app/
│   │   ├── (public)/          public pages: home, about, services, portfolio, testimonials, contact, legal, [slug] custom pages
│   │   ├── (dashboard)/admin/ Dashboard screens (all behind sign-in)
│   │   ├── (auth)/            sign-in, second factor, recovery, reset
│   │   ├── api/               only the protected revalidate handler (and nothing with business logic)
│   │   ├── sitemap.ts, robots.ts, not-found.tsx, error.tsx, layout.tsx
│   ├── components/
│   │   ├── ui/                shadcn primitives (generated, lightly themed)
│   │   ├── public/            page sections: Hero, ServiceCard, ProjectCard, CtaBand, Header, Footer
│   │   ├── dashboard/         tables, editors, media picker, enquiry inbox
│   │   └── forms/             shared form fields with accessible errors
│   ├── lib/
│   │   ├── api/               typed API client (the only place that calls fetch to the API)
│   │   ├── i18n/              message catalogs (en) and helpers
│   │   ├── theme/             design tokens loaded from site settings
│   │   └── seo/               metadata, JSON-LD builders
│   └── styles/ (globals.css, Tailwind theme tokens)
├── e2e/                       Playwright tests
├── public/                    static assets
└── next.config.ts, eslint.config.mjs, .env.example
```

## Rules

1. **Server Components by default.** Add `"use client"` only for real interactivity (forms, editor, menus). Keep client bundles small; public pages ship almost no JS beyond what they need.
2. **Public pages are prepared on the server and cached**, refreshed by the API's publish call through the protected revalidate handler (secret from env, constant-time compare). Pages already prepared should keep serving if the API is briefly down (graceful degradation).
3. **One API client** in `src/lib/api`. Components never call `fetch` on the API directly. The client uses shared types and parses responses with shared Zod schemas. Server-side calls forward the session cookie where needed; credentials are never exposed to client code.
4. **No secrets in the browser.** Only variables prefixed `NEXT_PUBLIC_` reach the client, and they must be non-sensitive (site URL, API base URL). Everything else is server-only.
5. **Never render untrusted HTML.** Avoid `dangerouslySetInnerHTML`. Rich text from the CMS is stored in a safe structured form or sanitised on the API and rendered through a vetted renderer. Enquiry text is displayed as plain text.
6. **Forms:** React Hook Form + the shared Zod schema. Required fields are marked **in words, not colour alone**; errors name the field, say how to fix it, are announced to assistive tech (`aria-live` / `aria-describedby`), and keep the user's input (FR-CON-02..04). Consent checkbox is **never pre-ticked** and links to the privacy notice.
7. **Sensitive Dashboard actions** (publish, delete, export personal data) show a confirmation (NFR-SAF-01); sign-in-again prompts appear when the API demands a fresh sign-in.
8. **Text is not hardcoded in components.** Use message catalogs from `src/lib/i18n` so Nepali can be added later; layouts must tolerate longer strings and Devanagari (NFR-INT-05). Show dates in the site time zone (`Asia/Kathmandu` by default) through one formatting helper.
9. **Theme from settings.** Colours, fonts and logo come from design tokens that site settings can override (NFR-FLX-03). Palette and logo are **not supplied yet (OI-02)**; use neutral tokens and a clearly marked placeholder. Do not invent a brand look.
10. **Never fabricate Owner-supplied content** (testimonials, stats, client names, prices, legal text). Dev placeholders must be obviously fake and flagged so they cannot reach production.

## Accessibility (WCAG 2.2 AA, public site and Dashboard)

- Semantic landmarks, one `h1` per page, logical heading order, skip link, visible focus, full keyboard operation, no keyboard traps.
- Contrast meets AA for all token combinations; touch targets ≥ 24 px (aim 44 px).
- Every public image has alt text or is marked decorative; the editor blocks publishing without it (FR-CNT-10, FR-MED-07).
- Respect `prefers-reduced-motion`. Animation, video and analytics are optional enhancements: if they fail, reading and sending an enquiry still work (NFR-COM-03).
- Mobile first: design for **320 px** wide, then enlarge. No horizontal scroll at 320 px or 400 % zoom.
- Test with axe in Playwright on every page type and with a keyboard-only pass for forms and the editor.

## Performance targets (public pages, p75)

LCP ≤ 2.5 s · INP ≤ 200 ms · CLS ≤ 0.1 · first load ≤ 1.5 MB (NFR-PER-01/02).

- Use the framework image component with explicit width/height, responsive sizes and modern formats; lazy-load below the fold.
- Self-host fonts, limit weights, use `font-display` and preload only what is needed.
- No layout shift from late-loading content; reserve space.
- Avoid third-party scripts. Analytics (when added) loads only after consent where required and must not block rendering.
- Check with Lighthouse/Web Vitals before calling a page done.

## SEO and sharing (DSC, SEO)

Per-page title and description, canonical URL, Open Graph and X cards, JSON-LD (Person/ProfessionalService, Breadcrumb), generated `sitemap.xml` and `robots.txt`, a real 404 and error page, and 301s from former addresses (BR-06). Brand name "Tarakhuk Pukar" appears in page titles and cards.

## Privacy and consent

Cookie/consent banner with **accept and decline equally easy**; nothing non-essential (analytics, embeds) runs before a choice (FR-PRV-06). Cookie preferences stay reachable from the footer. Do not add trackers or ad pixels.

## Dashboard specifics

- All routes under `/admin` are protected by checking the session **on the server**; client-side hiding is never the only guard. A signed-out visit redirects to sign-in without revealing what exists.
- Content editor: headings, lists, links, emphasis, quotes, images; autosave ≤ 30 s; preview of the draft; version list and restore; conflict message if another session changed the item (FR-CNT-*).
- Lists support search, filter by state/category, sort and reorder (FR-CNT-12).
- Idle session warning before the 30-minute expiry (value from API/config).

## Testing

- **Vitest + Testing Library** for components and helpers: forms, validation messages, formatting, i18n.
- **Playwright** end-to-end for: visitor → enquiry (UC-02), sign-in with second factor (UC-03), publish a project (UC-04), restore a version (UC-05). Run axe on each page type. Test at 320 px and desktop widths.
- Mock the API at the network boundary; keep a few tests against the real local API.

## Commands (from repo root)

```powershell
pnpm --filter @app/web dev            # port 3000
pnpm --filter @app/web typecheck
pnpm --filter @app/web lint
pnpm --filter @app/web test
pnpm --filter @app/web test:e2e
pnpm --filter @app/web build
```

## Do not

- Do not import Prisma, Better Auth server code, or anything from `apps/api`.
- Do not duplicate validation rules; import them from `@app/shared`.
- Do not store tokens or session data in `localStorage`; the session is an HttpOnly cookie.
- Do not use colour alone to convey state or required fields.
- Do not add a UI or animation library without need; check size impact first.
- Do not edit shadcn primitives in ways that break accessibility; re-check keyboard and focus after any change.

## Design system (source of truth for the look)

The visual design comes from the Claude design system artifact **"Design system: Dynamic Personal Professional Website"** (slug `9b967b04-588e-4d39-94df-964d20234dbc`; it is titled "Tarakhuk Pukar" inside). A second artifact, **"Admin access design system"** (`80f1fe41-4731-4585-968f-7ecf85c307c6`), covers the sign-in, session and account screens. **The two disagree** (typefaces, accent names, no-motion rule). When the sign-in screens are built, use the admin one for those screens only and ask the Owner which wins on any clash.

Ported into the app:

- `src/styles/tokens.css`: colour (dark default, light via `data-theme="light"`), spacing, radius, motion.
- `src/styles/design-system.css`: `ds-*` component classes (wordmark, button, header, nav, footer, hero, eyebrow, skip link).
- `src/app/globals.css`: Tailwind theme mapping (`bg-surface-2`, `text-text-2`, ...) and the type scale (`t-display`, `t-h1`, `t-h2`, `t-body-lg`, `t-small`).
- `src/components/ui` (Wordmark, Button) and `src/components/layout` (SiteHeader, SiteFooter).

Rules: change tokens, not screens; never hard-code a colour, font or size; one accent only; sentence case; placeholder content is labelled "Sample content, not production data"; no feature, section or status the SRS does not list. Fonts are Inter and JetBrains Mono through `next/font/google`. In this Next.js version an `error.tsx` receives `retry`, not `reset`.

## Sign-in screens (built)

Routes: `/sign-in`, `/sign-in/verify` (authenticator code or recovery code), `/setup-authenticator` (password, QR and setup key, confirm code, recovery codes shown once), `/admin` (server-side session check, placeholder content, sign out). Browser calls go through `src/lib/api/auth-client.ts` (Better Auth client, `credentials: "include"`); server pages use `src/lib/api/account.ts`. Look follows the Claude design **"pukarman.com.np admin sign-in and access design"** (slug `e34f2e58-ebb8-4ce0-99de-1af3d927fce5`, board Main/SignInStates): IBM Plex Sans and Mono, its own blue accent and light/dark palette, contour art either side, 48 px controls, icon notices. These tokens are scoped to `.tp` in `src/styles/auth.css` and the fonts load only in the `(auth)` and `admin` layouts; the public site keeps the main design system (Inter, cyan). The design has no second-factor screens, so `/sign-in/verify` and `/setup-authenticator` reuse its components. Its session lengths (2 h / 24 h), 15-character password minimum and server-command password reset are **not** used: the SRS values in the API win. "Forgot your password?" links to `/forgot-password` (asks for an e-mail, always shows the same "check your email" answer) and the e-mailed link lands on `/reset-password?token=…` (new password and repeat; a bad or used link shows the dead-link notice). A reset never signs anyone in: it returns to `/sign-in?reason=password-changed`, and the authenticator code is still asked for. These two screens reuse the sign-in components; the design has no reset board. The auth screens were re-checked against the **"Admin access design system"** (slug `80f1fe41-4731-4585-968f-7ecf85c307c6`): tokens match, `accent-active` (pressed state) was added, and a failed sign-out or an unreachable server offers a "Try again" button. The first visit follows the device light/dark setting (`.tp.auto`); the owner's choice is then kept in `localStorage` under `tp-theme` (display only).

## Account settings and audit log (built)

`/admin` pages use `AdminFrame` (`components/admin/admin-frame.tsx`: top bar with the Account menu, one content column; Phase 2 adds the side navigation to it). `/admin/account`: change password (current, new, repeat, error summary with links, 12 to 128 characters), sign-in details, active sessions (sign out one or all others), replace recovery codes (shown once), replace authenticator (turns the old one off, then goes to `/setup-authenticator`). `/admin/audit`: read-only table with filters, plain GET form, "Show older entries" paging. All text is in `messages.account`, `messages.reauth`, `messages.menu`, `messages.audit`.

Fresh sign-in (FR-AUT-15): when the API answers `REAUTHENTICATION_REQUIRED`, `useReauth()` opens `ReauthDialog` (modal, focus on "Sign in again", Escape cancels, Tab stays inside). "Sign in again" signs out, then goes to `/sign-in?reason=reauth&next=/admin/account`; sign-in and verify keep `next` and return there. `next` is only accepted when `safeNext()` says it is a path under `/admin` (no open redirect). Browser calls to the Dashboard API go through `lib/api/admin-client.ts`; server pages use `adminGet()` in `lib/api/account.ts`. Times go through `lib/format-date.ts` (Asia/Kathmandu).

## Dashboard frame, Overview and session care (built)

`AdminFrame` (`components/admin/admin-frame.tsx`) takes the signed-in `account` from the server-side check (`getAccount()` returns the user and the session policy) and renders: the top bar with the Account menu, the side navigation (`nav-items.ts` lists only pages that exist; add a link when a page is built), the drawer below 1024 px (`nav-drawer.tsx`: focus starts on Close, Tab stays inside, Escape and an outside click close it, focus returns to the menu button), and `SessionWatch`. While the menu or the drawer is open the page under it is `inert`. All modal dialogs use `Modal` (`modal.tsx`): `aria-modal`, focus on the element marked `data-autofocus`, Tab trapped, Escape runs `onEscape` (leave it out when Escape must do nothing), focus returned on close.

`SessionWatch` (FR-AUT-13) uses the numbers from the API: while the Owner is active the session is renewed through `GET /account/me` at most every few minutes; five minutes before the idle limit it asks "Stay signed in?" (Escape means stay); when the time is up it asks the server, and only if the server says the session ended does it show the solid "Sign in again to continue" dialog (Escape does nothing), which returns to the same page after sign-in (`?reason=expired&next=`). It compares clock times, so a sleeping laptop or background tab is handled on waking. A second tab's activity is not shared, so one tab may ask a question the other would not.

`/admin` is the Overview (`overview-view.tsx`, plain markup rendered on the server): content by state, what is scheduled (site time zone), and "Needs your attention" built from the API's alert ids (`messages.overview.alerts`; an unknown id is ignored, not shown raw). A part the role may not see is simply absent.

## General Settings (built)

`/admin/settings` (`components/admin/settings/`): four forms, each saving its own key through `adminRequest("PUT", "/settings/:key", value)` with `useSaveSetting`: website name, colours and typeface (live contrast warning and preview), contact details and links, time zone / working days / maintenance mode. The forms use the shared schemas as their resolver, so the browser and the API apply the same rules; a blank field means "not set". All text is in `messages.settings`. What was typed is kept when a save fails. Reached from the Account menu until the side navigation arrives.

## Refresh route

`POST /api/revalidate` (`app/api/revalidate/route.ts`, helpers in `lib/revalidate.ts`) is how the API tells the web app that published content changed (NFR-PER-07). It needs `Authorization: Bearer <REVALIDATE_SECRET>` (server-only variable, compared in constant time after hashing; no secret configured means every call is refused), takes `{ tags: [...] }`, and only accepts `content`, `content:{type}`, `content:{type}:{slug}`, `settings`, `menus`, `media` and `taxonomy`. It calls `revalidateTag(tag, { expire: 0 })` so the next visitor gets fresh content, never the old copy (this Next.js version needs the second argument). It holds no other logic. Public pages added in Phase 5 must read content with these tags (`cacheTag`) and also set a short time-based lifetime as a fallback in case a refresh call is lost.

## End-to-end and accessibility tests

`pnpm test:e2e` (Playwright, `apps/web/e2e/`). Needs `pnpm db:up` (Postgres and Mailpit). It starts its **own** API on port 4100 and a production build of the web app on port 3100 (built into `.next-e2e`, so a running dev server is untouched) against a throwaway database ending in `_e2e`, created and migrated by `e2e/support/global-setup.ts`. Never the dev database. Helpers in `e2e/support/`: `state.ts` (empty the tables, run the real seed script, enrol the authenticator through the API, age the sessions, read mail from Mailpit), `totp.ts` (acts as the authenticator app), `ui.ts` (sign in, menu, `noticeAlert`). Use `noticeAlert(page)` for error messages: Next.js has its own hidden `role="alert"` route announcer. Specs run one at a time and each test or describe starts from a freshly seeded Owner. `accessibility.spec.ts` runs axe at 320 px and 1280 px in dark and light on every auth and Dashboard page type; add a page there when you add a page type. CI runs this in `.github/workflows/e2e.yml` when web, API or shared code changes.
