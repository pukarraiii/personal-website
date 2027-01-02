# Requirement coverage

Which tests prove which requirements. Updated at the end of each build phase. The SRS (TP-SRS-001 v1.1) holds the requirement text and the verification method: **T** test, **D** demonstration, **I** inspection, **A** analysis. Priority: **Must** or **Should** (Could items are not in 1.0).

Status: **Verified** (a passing automated test or a recorded inspection), **Deferred** (needs the Owner's written agreement), **Open** (not built yet).

Test locations: API tests in `apps/api/test/`, web component tests in `apps/web/test/`, end-to-end and accessibility tests in `apps/web/e2e/`.

## Phase 1: sign-in, access and audit (AUT, ACC, AUD)

| ID | Pri. | Method | Status | Proof |
|---|---|---|---|---|
| FR-AUT-01 sign-in needs e-mail, password, then a second factor | Must | T | Verified | `auth.test.ts` "requires the authenticator code after the password once enrolled", "refuses a signed-in session until the second factor is enrolled"; e2e `sign-in.spec.ts` |
| FR-AUT-02 authenticator code; e-mail never a factor | Must | T | Verified | `auth.test.ts` (TOTP flow; no e-mail code configured); e2e `sign-in.spec.ts` |
| FR-AUT-03 passkeys | Should | T | **Deferred** | Not built. Needs the Owner's written agreement to defer; asks OI-10 (passkeys at launch?) |
| FR-AUT-04 recovery codes, single use, replaceable | Must | T | Verified | `sessions-alerts.test.ts` "recovery codes" (3 tests); e2e `recovery.spec.ts`, `account.spec.ts` "replaces the recovery codes" |
| FR-AUT-05 12 to 128 characters, any Unicode | Must | T | Verified | `policy.test.ts` "enforces length only"; `packages/shared` `auth.test.ts` |
| FR-AUT-06 no composition rules, no periodic change | Must | T | Verified | `policy.test.ts` "imposes no composition rules" |
| FR-AUT-07 common and compromised passwords refused | Must | T | Verified | `policy.test.ts` (bundled 12+ character list); `password-reset.test.ts`, `fresh-signin.test.ts` (policy on reset and change) |
| FR-AUT-08 no hints or security questions | Must | I | Verified | Inspection of the sign-in, reset and set-up screens: no such fields |
| FR-AUT-09 lock after repeated failures | Must | T | Verified | `auth.test.ts` "locks sign-in after repeated failures", "locks an unknown e-mail the same way" |
| FR-AUT-10 messages never reveal what was wrong | Must | T | Verified | `auth.test.ts` "same answer for a wrong password and an unknown e-mail"; `password-reset.test.ts`; e2e `sign-in.spec.ts` "one message" |
| FR-AUT-11 reset link: single use, 30 minutes, keeps the second factor | Must | T | Verified | `password-reset.test.ts`; e2e `recovery.spec.ts` (reset, then the code is still asked for; link dead after use) |
| FR-AUT-12 reset or change ends other sessions | Must | T | Verified | `password-reset.test.ts` "ends every other session"; `fresh-signin.test.ts` "password change ends other sessions"; e2e `account.spec.ts` |
| FR-AUT-13 30 min idle, 12 h maximum (proposed) | Must | T | Verified | `auth.test.ts` "sessions (FR-AUT-13)" |
| FR-AUT-14 view and end sessions | Must | T | Verified | `sessions-alerts.test.ts` "active sessions"; e2e `account.spec.ts` "lists sessions and signs out the other devices" |
| FR-AUT-15 sign in again before password or factor changes | Must | T | Verified | `fresh-signin.test.ts` (all four routes); e2e `account.spec.ts` "asks for a new sign-in" (dialog, return to the same page). Export and restore routes do not exist yet: the gate (`requireFreshSignIn`) is ready for them |
| FR-AUT-16 e-mail on new device, password or factor change, lock | Must | T | Verified | `sessions-alerts.test.ts` "security alert e-mails"; e2e `account.spec.ts` new-device alert. Delivery needs a real mail provider (OI-07) |
| FR-AUT-17 no public registration | Must | I | Verified | `auth.test.ts` "has no public registration" |
| FR-ACC-01 one Owner role with every permission | Must | I | Verified | `apps/api/src/config/policy.ts` (`ROLE_PERMISSIONS`) |
| FR-ACC-02 session and permission checked in the API | Must | T | Verified | `auth.test.ts` "access control"; `fresh-signin.test.ts` (every method on `/admin/audit` is 401) |
| FR-ACC-03 refused unless permitted | Must | T | Verified | `auth.test.ts` "denies a role that lacks the permission"; `policy.test.ts` |
| FR-ACC-04 unauthenticated requests do not reveal records | Must | T | Verified | `auth.test.ts` "refuses every admin route without a session, with one identical answer" |
| FR-ACC-05 another website cannot act in the Owner's name | Must | T | Verified | `fresh-signin.test.ts` "only the website may change things" (origin check on every state-changing `/admin` request) |
| FR-ACC-06 further roles can be added | Should | A | Verified | Permissions are checked by name against a role map (`ROLE_PERMISSIONS`); a new role is a new map entry |
| FR-AUD-01 sign-ins, changes and failures recorded | Must | T | Verified for authentication events | `auth.test.ts` "audit (AUD)"; `sessions-alerts.test.ts`. Publication, deletion, export, backup and restore events come with those features |
| FR-AUD-02 entries cannot be edited or removed in the Dashboard | Must | T | Verified | `auth.test.ts` "offers no way to change or remove entries" |
| FR-AUD-03 no passwords, codes or session ids in logs | Must | I | Verified | `auth.test.ts` "records sign-in events without secrets"; alert audit entries hold only the kind of alert |
| FR-AUD-04 retained 12 months (proposed) | Must | T | **Open** | Only the setting exists (`AUTH_POLICY.auditRetentionDays`). The deletion job is part of the retention tasks (Phase 7) |
| FR-AUD-05 view and filter the log | Should | D | Verified | `auth.test.ts` "filters by action, outcome and time"; e2e `account.spec.ts` "shows the audit log read-only, with filters" |

## Phase 2: content lifecycle (CNT and related)

Proof is in `apps/api/test/content-lifecycle.test.ts` unless stated. Rows marked **Partly** are finished in the phase named.

| ID | Pri. | Method | Status | Proof |
|---|---|---|---|---|
| FR-CNT-01 exactly one state | Must | T | Verified | "states and transitions"; the database enums match the shared lists |
| FR-CNT-02 draft changes do not alter the live copy | Must | T | Verified | "keeps showing the old text while a published item is edited" |
| FR-CNT-03 preview needs a session | Must | T | Partly | API verified; a Preview screen shows the working copy (title, text, pictures) behind the sign-in. The full public layout comes with the public site (Phase 5) |
| FR-CNT-04 scheduled publication within 5 minutes | Should | T | Verified | `content-jobs.test.ts` "scheduled publication": publishes when due and not before, latest text, once even with overlapping runs, never for unscheduled or trashed items; the scheduler runs every minute |
| FR-CNT-05 times in the site time zone | Must | T | Verified | Schedule dialog takes and shows Nepal time, converted to UTC for the API (`content-editor.test.tsx` "time in Nepal", e2e "refuses a time that has passed"); a time in the past is refused with "Publish now" offered |
| FR-CNT-06 last 20 versions with author and time | Should | T | Verified | "keeps the last 20 and never drops the live one", "keeps a version on save and publish" |
| FR-CNT-07 view and restore a version as a new draft | Should | T | Verified | API, and the Versions dialog (e2e "restores an earlier version as the working copy") |
| FR-CNT-08 autosave at most 30 s apart | Should | T | Verified | `content-editor.test.tsx` "autosave": saves a few seconds after typing stops, and within 30 s even when typing never pauses; autosave makes no version; e2e "saves what is typed by itself" |
| FR-CNT-09 editor with safe markup | Must | T | Verified | Tiptap editor limited to headings, lists, links, emphasis, quotations and library pictures; pasted scripts, handlers, unsafe links, iframes are dropped in the editor and again by the API (e2e "drops pasted scripts, event handlers and unsafe links", "formats text with the toolbar"); links must be https, mailto or a site path |
| FR-CNT-10 publishing blocked when required fields are missing | Must | T | Verified | API per type, and the editor lists each missing field in words (e2e "names what is missing"). Warnings for missing search text and internal links to unpublished content: PR F |
| FR-CNT-11 delete moves to Trash, 30 days | Must | T | Verified | Trash and restore (`content-lifecycle.test.ts`); removal after 30 days with its versions and audit entry (`content-jobs.test.ts` "Trash removal after 30 days") |
| FR-CNT-12 lists with search, filter, sort, reorder | Must | D | Verified | API, and the list screen (search, state filter, sort, keyboard-operable Move up/down, Trash view with restore; `content-editor.test.tsx` "ContentList") |
| FR-CNT-13 two editors cannot overwrite each other | Should | T | Verified | API, and the editor dialog (Escape does nothing; load the latest, or keep mine and save; e2e "asks what to do when someone else saved first") |
| FR-CNT-14 publish, unpublish, delete, restore audited | Must | T | Verified | "records publish, unpublish, trash and restore"; written in the same transaction |
| FR-PGM-08 slug proposed, editable, unique | Must | T | Verified | "creating items" |
| FR-SEO-04 redirects, no loops | Should | T | Verified | Automatic redirects ("never leaves chains or loops"); the Redirects screen and API (`redirects.test.ts`: loops, chains, reserved and live addresses refused; `seo-redirects.test.tsx`; e2e `seo.spec.ts`) |
| BR-05 deleted content recoverable for 30 days | Must | T | Verified | As FR-CNT-11 |
| BR-01 only Published content is visible | Must | T | Verified | "publishing and what visitors see"; public responses carry no draft or internal fields |
| BR-06 changed addresses redirect | Must | T | Verified | "addresses and redirects" |
| FR-MED-01 upload images, SVG and PDF | Must | T | Partly | API verified (`media-api.test.ts` "uploading"). Upload screen verified (`media.test.tsx`, e2e `media.spec.ts`: upload, plain refusal of a renamed file) |
| FR-MED-02 size limits | Must | T | Verified | "stops files over the size limit while they arrive" (10 MB picture, 15 MB document; _(proposed)_ numbers in `config/media.ts`, OI-04) |
| FR-MED-03 SVG and PDF made safe | Must | T | Verified | `media-pipeline.test.ts`: 25 SVG attack inputs removed, 9 rejected, PDF with scripts refused. Limit: a PDF that hides a script inside a compressed part is not caught; documents are never opened by the server (Owner to confirm, OI-04 list) |
| FR-MED-04 type decided by content | Must | T | Verified | "refuses a file by what it is" (AC-MED-1) |
| FR-MED-05 damaged and oversized-pixel files refused | Must | T | Verified | "refuses damaged pictures, decompression bombs" |
| FR-MED-06 sizes for different screens | Must | T | Verified | "makes WebP sizes up to the original width"; never larger than the original; animated GIF kept |
| FR-MED-07 alternative text, decorative flag | Must | T | Partly | Stored, edited and shown to visitors (`media-api.test.ts` "finding and editing"). Publishing or scheduling is blocked while a used picture has no alternative text and is not decorative, naming the field (`media-rules.test.ts`, "publishing with pictures"); the check runs again when a scheduled item falls due. Each content type's editor (Phase 4) only has to store pictures as `{ "mediaId" }` |
| FR-MED-08 location and device data removed | Must | T | Verified | "removes location data from what is stored" (AC-MED-2), checked on the stored bytes |
| FR-MED-09 replace, delete, where used | Must | T | Verified | "replacing" and "deleting": same id kept; delete blocked while content (draft or live) or a setting uses it, and the answer lists where |
| FR-MED-10 storage meter | Should | T | Partly | API verified ("the storage meter"); the allowance is a placeholder until the hosting plan is known (OI-04). Shown on the library page as a labelled meter and in words (`media.test.tsx`). The 80 percent warning on the Overview is verified (FR-DSH-05) |
| FR-ERR-03 storage down: refuse uploads, the rest works | Must | T | Verified | "storage trouble" |
| FR-ERR-04 a failure leaves data consistent | Must | T | Verified (content) | "changes nothing when the audit entry cannot be written" |
| NFR-PER-07 change visible within 60 s | Must | T | Partly | Refresh chain verified: tags named after commit, sent to the web route with the shared secret, retried (1 s, 5 s, 30 s) and never blocking or undoing a publish (`revalidator.test.ts`); the route marks tags stale at once (`apps/web/test/revalidate-route.test.ts`; checked live against a real Next.js server). Pages that read these tags exist from Phase 5, where the time-to-visible is measured |
| FR-ERR-03 a failing external service does not stop the rest | Must | T | Verified (refresh) | "a publish never depends on the web app" |
| FR-SET-01 site name, brand mark, icon, colours, typefaces | Must | D | Partly | Name, colours and typeface built and tested (`settings.test.ts`, `settings-forms.test.tsx`, e2e `settings.spec.ts`). Colours start empty (no palette supplied, OI-02); the typeface list is proposed. API for brand mark and site icon verified (`media-rules.test.ts`: only ready pictures, kept when the name is saved, shown in the public settings); the picker in General Settings is built and tested (`media.spec.ts` "chooses the brand mark") |
| FR-SET-02 contact details and social links | Must | D | Verified | `settings.test.ts` (https links only, blanks mean not set); e2e "saves contact details and shows them to visitors" |
| FR-SET-06 retention periods, time zone, working days, maintenance mode | Must | D | Partly | Time zone, working days and maintenance mode saved and readable by visitors; retention periods come with the retention tasks (Phase 7). The public maintenance page and the use of the time zone by pages are Phase 5 |
| FR-SET-07 warn about colours that fail contrast | Should | T | Verified | `shared/settings.test.ts` (WCAG ratios), `settings.test.ts` (warnings returned, never blocking), form test (warns as you type), e2e |
| FR-SET-03, 04, 05, 08 notification addresses, consent wording, enquiry options, optional features | Must / Should | D, T | **Open** | Built with the features that use them (Phases 6 and 7) |
| FR-DSH-02 counts by state, items scheduled | Must | T | Verified | `overview.test.ts` "content counts and scheduled items" (every state, soonest first, at most ten); `overview-view.test.tsx`; e2e `dashboard.spec.ts` "shows how much content is in each state" |
| FR-DSH-05 alerts for failed e-mail, failed backup, storage, security events | Must | T | Partly | Alert framework and the security-event source verified (`overview.test.ts` "alerts about security events": failed sign-ins, failed codes, locks, new devices, last 7 days only, no personal detail; e2e "points out failed sign-ins"). Failed e-mail (Phase 6), storage (Phase 3) and failed backup (Phase 8) register their own sources |
| FR-DSH-01, 03, 04 enquiries, quick actions, visitor summary | Must / Should | T, D | **Open** | Phases 6, 4 and 7 |
| FR-AUT-13 idle warning before the session ends | Must | T | Verified | `session-watch.test.tsx` (question five minutes before the limit, renewal while active, Escape stays signed in, ended dialog, server unreachable); e2e `dashboard.spec.ts` "looking after the session" with a fake clock; the numbers come from the API (`overview.test.ts` "the session policy") |
| NFR-FLX-03 theme values from settings, not content | Should | D | Partly | Stored, validated and exposed through `/api/v1/public/settings`; the public site applies them in Phase 5 |

## Accessibility of the auth and Dashboard pages (NFR-INT-01)

`apps/web/e2e/accessibility.spec.ts` runs axe (WCAG 2.0, 2.1 and 2.2 level A and AA rules) on sign-in, code step, forgot password, reset password (form and dead link), authenticator set-up (both steps), Overview, Account Settings, Audit log, the account menu and the sign-in-again dialog. Each runs at 320 px and 1280 px, in dark and light, and checks for no sideways scrolling at 320 px. **This is automated checking only.** It does not replace the full accessibility assessment (keyboard-only and screen reader pass) required before launch (SRS acceptance criterion 5).

## Not covered yet

Every other module (content, media, enquiries, privacy, analytics, backup) starts at **Open**; rows are added as each phase begins.
| FR-SVM-01 create, edit, duplicate, publish, unpublish, delete services | Must | T | Verified | API, and the service list and editor (`services-testimonials.spec.ts`: create, refused publish naming the fields, publish, reload keeps everything; duplicate and Trash from the shared frame) |
| FR-SVM-03 price and currency, NPR default | Must | T | Verified | `content-fields.test.tsx`: an empty amount means no price (“Contact for quote”, AC-SVC-1 in e2e), zero or a bad code is not stored and says why; a second currency is optional and never converted |
| FR-SVM-05 warn before deleting what others refer to | Should | T | Partly | `GET /content/:id/mentions` verified; the warning dialog: PR B/C |
| FR-PRM-02, 03, 08 categories and tags: create, merge, delete with replacement | Must/Should | T | Verified | API, and the Categories and tags screen: add, rename (duplicate refused), merge, delete listing the projects and needing a replacement or a clear yes (`projects-taxonomy.test.tsx`, e2e `projects-taxonomy.spec.ts`) |
| FR-PRM-06, FR-PRJ-09 client permission starts as no; name hidden without it | Must | T | Verified | API, and the editor (the box starts unticked with its explanation; e2e "the client's name is left off the public page unless permission is recorded", AC-PRJ-2) |
| FR-TSM-02..04, FR-TST-04, FR-TST-07 permission, its date, withdrawal, photograph | Must | T | Verified | API, and the editor: permission, date (not in the future), private note, photograph permission; publishing is refused without them; "Record withdrawal" asks first, then unpublishes at once (AC-TSM-1 in e2e) |
| FR-TSM-05, FR-TST-05 no ratings, no generated testimonial text | Must | I | Verified | Schemas are strict: a `rating` field is refused (`content-fields.test.ts`) |
| FR-HOM-10 Home page cannot be deleted or unpublished | Must | T | Verified | API "the locked Home page"; the Home page editor shows no Unpublish or Trash (e2e `profile-home-menus.spec.ts`) |
| FR-PGM-06, 07, FR-NAV-03, 04 menus and their warnings | Must/Should | T | Verified | API "menus"; the Menus screen: rename, show/hide, reorder, remove after confirming, add a page or an address, warning for an unpublished page (`profile-home-menus.test.tsx`, e2e) |
| AC-PFM-1, AC-ABT-2 experience dates | Must | T | Verified | Fields test, and the editor refuses an end before the start with the reason (e2e); "I still do this" shows Present |
| FR-SVM-02 display order, featured | Must | T | Verified | Order buttons, the Featured flag, and the Home page featured list in the chosen order (e2e "a service is featured in the chosen order and only three fit") |
| FR-SVM-04 audience tags, related projects and testimonials | Should | D | Verified | Service editor: audience checkboxes, related pickers (`content-fields.test.tsx`, e2e "links a related project") |
| FR-TSM-05 no function that writes testimonial text | Must | I | Verified | Editors have no rating, suggestion or generation control (`content-fields.test.tsx`) |
| FR-PRM-01 create, edit, duplicate, publish, unpublish, delete projects | Must | T | Verified | Project editor on the shared frame; AC-PRM-1 in e2e (refused with each missing field named, then published) |
| FR-PRM-04 gallery of up to 20 with captions, reorderable | Must | D | Verified | `projects-taxonomy.test.tsx` (limit of 20, add/remove/move buttons) |
| FR-PRM-05 cover and focal point | Should | D | Verified | Labelled sliders and a preview of the crop; saved with the cover (e2e "the focal point is saved with the cover") |
| FR-PRM-07 featured and order | Must | T | Verified | Featured flag, order buttons, and the Home page list (up to 6 projects) |
| FR-PFM-01, 02 tagline, biography, portrait; add, edit, reorder, remove skills, experience, education, certifications | Must | D | Verified | Profile screen and entry editors (`profile-home-menus.test.tsx`, e2e) |
| FR-PFM-03, FR-ABT-06 hide any profile section | Must | T | Verified | Setting `profile.hidden` (API test, public read); the box saves at once and goes back on failure; the public About page applies it in Phase 5 |
| FR-ABT-03 skill levels are words only | Must | I | Verified | The level list offers Working, Proficient, Advanced and "Not shown"; no number or bar (`profile-home-menus.test.tsx`) |
| FR-HOM-04, FR-PGM-02 show, hide, reorder Home sections; see which will not appear | Must | D | Verified | Home editor section list with a "will not appear" list naming each section hidden or empty (unit and e2e); a live preview of the page comes in Phase 5 |
| FR-HOM-05, FR-PGM-03 featured services, projects, testimonials, in order | Must | T | Verified | Ordered picker; limits 3, 6 and 6 are enforced by the API (`content-fields.test.ts`); the testimonial limit is proposed |
| FR-HOM-08, FR-PGM-04 highlights, steps, logos with permission | Must | I/D | Verified | Owner-typed figures only; a logo is counted as shown only with permission ticked and dated |
| FR-PGM-05 custom page menu placement | Should | D | Verified | "Menu places" boxes on the page editor add or remove its entry in the main or footer menu (e2e) |
| FR-SEO-01 title, description, sharing picture per page and item, with defaults | Should | D | Verified | "Search and sharing" fields on services, projects, custom pages and the Home page; empty means the default shown beside the field (`seo-redirects.test.tsx`, e2e) |
| FR-SEO-02 preview and warnings for missing or over-long text | Should | D | Verified | Search and sharing previews and a "Worth a look" list: no description, no sharing picture, a default title or description that is too long |
| FR-SEO-03 exclude a page from search indexing | Should | T | Partly | The box saves `seo.noindex` (e2e); the page's robots tag and the sitemap leaving it out come with the public site in Phase 5 |
| FR-SEO-05 search-tool verification values | Could | T | Deferred | Not in v1.0 (root CLAUDE.md: Could-haves wait for 1.x) |
| FR-NAV-01, 02 header with brand mark, name and primary menu; brand links Home | Must | I/T | Verified | `SiteHeader` (`public-shell.test.tsx`: mark and name together, link to `/`); the brand mark comes from the `site` setting |
| FR-NAV-03, 04 menus show the Owner's entries in order; entries to unpublished content are not shown | Must | T | Verified | API hides them; e2e "a published page joins the menu ... and leaves when unpublished" (with the real refresh wired) |
| FR-NAV-05 current page or section marked | Must | T | Verified | `isCurrentPath` unit tests; e2e checks `aria-current` |
| FR-NAV-06 menu collapses on small screens and announces open or closed | Must | T | Verified | `PrimaryNav` (unit and e2e at 375 px); without script the links simply show |
| FR-NAV-07 footer: contact, social links, privacy link, copyright | Must | I | Partly | Contact, social (no opener), the Owner's footer menu (legal pages appear when published) and copyright are built; cookie preferences arrive with consent in Phase 7 |
| FR-NAV-08 skip to main content | Must | T | Verified | e2e: first Tab stop, Enter lands on the main content |
| FR-NAV-10 one header call to action the Owner sets | Should | D | Verified | "Header button" setting; shown only when set (unit and e2e) |
| FR-PGS-06 error page without internal detail | Must | T | Partly | `error.tsx` shows no detail; the way to contact the Owner comes with the contact page (Phase 6) |
| FR-PGS-07, 08 maintenance page with contact details, status 503; 404 status | Must | T | Verified | `proxy.ts` (Dashboard, sign-in and the API stay open; fails open if settings cannot be read); e2e checks 503, contact e-mail, sign-in reachable, and 404 status |
| FR-SEO-02 (site side), sitemap | Should | T | Verified | `sitemap.xml` lists published, indexable pages only; a page marked "do not list" or unpublished leaves it (e2e); `robots.txt` keeps `/admin` out |
