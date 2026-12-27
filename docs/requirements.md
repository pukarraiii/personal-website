# Requirements guide

Source: SRS chapters 6–8 and 13. The SRS holds the full numbered requirements (FR-xxx-nn). This file lists modules and the rules developers trip over most. **Read the SRS section for a module before building it.**

## ID conventions

Requirements use *shall*; importance comes from the **Priority** column, not the verb.

- **Must**: release cannot be accepted without it. **Should**: planned for 1.0, deferrable only with the owner's written agreement. **Could**: later 1.x.
- Verify methods: T test, D demonstration, I inspection, A analysis.
- Prefixes: BO, BR, UC, AC, FR, NFR, CN, AS/DP, IR, RSK, DR, OI.
- Numbers marked *(proposed)* are the author's suggestions; do not treat as final, and make them **configurable constants**, not scattered literals.

## Module codes

**Public website (FR):** NAV navigation/layout · HOM home · ABT about/profile · SVC services · PRJ portfolio · TST testimonials · CON contact/enquiry · PGS legal, custom and system pages · SRC site search (Could) · DSC discoverability/sharing.

**Dashboard (FR):** AUT sign-in/account security · ACC roles/access · DSH overview · CNT content lifecycle/publishing · PGM home/page/menu · SVM services · PRM projects · PFM profile · TSM testimonials · MED media · ENQ enquiries · SEO search/sharing settings · SET site settings · ANL analytics · AUD audit log · BKP backup/export/recovery.

**System-wide:** NTF notifications · PRV privacy and consent · errors and resilience.

## Authentication and access (AUT, ACC)

- Sign-in = e-mail + password, then a second factor. TOTP authenticator required; **e-mail is never a second factor**; passkeys supported (OI-10: required at launch?). Single-use recovery codes issued at enrolment.
- Password: min 12 chars, accept ≥64, any Unicode, no composition rules, no periodic change, reject common/compromised passwords, no hints or security questions.
- Lock after 5 consecutive failures for 15 min *(proposed)*. Sign-in and recovery messages never reveal whether e-mail or password was right.
- Reset link: single-use, 30 min, does not bypass second factor; reset or change ends all other sessions.
- Session: ends after 30 min idle and 12 h maximum *(proposed)*. Owner can list and end sessions.
- **Fresh sign-in required before**: changing password, e-mail or second factor; exporting data; restoring a backup.
- Alert e-mail on unrecognised-device sign-in, password/factor change, account lock.
- No public registration (FR-AUT-17).
- Access: one role (Owner) in v1.0 but permission model open to more roles. **Check session and permission in the API on every action**, deny by default, unauthenticated requests refused without revealing whether a record exists, CSRF protection on state-changing actions.

## Content lifecycle (CNT)

- One state per item: **Draft, Scheduled, Published, Unpublished, Trash**.
- Editing a published item changes only a draft until published. Preview needs a signed-in session. Scheduled publish within 5 min. Times entered and shown in site zone (default **Asia/Kathmandu**); stored in one unambiguous reference time (DR-03).
- Keep ≥ last 20 versions with author and time; restore creates a new draft. Autosave ≤ 30 s. Block publish when required fields or alt text are missing; warn on missing metadata or broken internal links. Delete moves to Trash (30 days). Prevent silent overwrite between two editing sessions (optimistic concurrency). Publish, unpublish, delete, restore are audited.
- Editor allows headings, lists, links, emphasis, quotes, images; **strips unsafe markup** from typed and pasted text.
- Changing a published slug creates a redirect (BR-06). Slug unique per content type (DR-01).

## Enquiries (CON, ENQ)

- Form on Contact, reachable from service and project pages. Validate on client **and** server; errors name the field, explain the fix, are announced to assistive tech, and keep entered data.
- Consent control **not pre-ticked**, links to privacy notice; no consent, no submission. Record notice version, consent time and source page.
- Abuse protection by rate limit and non-puzzle screening; suspected spam goes to a **spam folder, not discarded**. **No attachments.** Ask not to include sensitive personal data.
- Idempotent: repeated send creates one enquiry. On success show a reference number. **Store first, e-mail second**; a stored enquiry survives e-mail failure. If storing fails, never report success; keep the text and show direct contact options.
- Owner e-mail per enquiry; enquirer acknowledgement with reference number that **does not repeat the message**.
- Statuses: New, In progress, Replied, Closed, Spam, Archived. Notes, follow-up date, first-reply time, reply by e-mail or recorded reply. Content shown as **plain text only**. CSV export needs fresh sign-in and defends against formula injection. Delete or anonymise on request; retention 24 months after closure, spam 30 days.

## Media (MED)

- Types: JPEG, PNG, WebP, AVIF, GIF, SVG, PDF. Limits 10 MB image, 15 MB document *(proposed)*.
- Detect type from **content**, not name. SVG only after active content is removed, else reject. Never execute uploads. Strip EXIF location/device data. Generate responsive sizes and formats. Alt text or "decorative" required for public images. Show where an item is used; block deleting items in use unless replaced. Show storage used and remaining.

## Notifications (NTF) and privacy (PRV)

- Failed e-mail retried ≥ 3 times with increasing delay, then shown as failed in the Dashboard. Sent from the Owner's domain with SPF, DKIM, DMARC. Plain-text readable, minimum personal data, branded.
- Collect only what is needed; **no fields for caste, ethnicity, religion, political opinion, health, sexual orientation or government ID numbers**. Version every privacy notice and consent wording. Owner can find all records for an e-mail address; privacy requests logged and completable in 30 days *(proposed)*. Retention applied **automatically**. Declining cookies as easy as accepting; **nothing non-essential runs before a choice**. No selling or sharing for advertising. Documented breach procedure.

## Backup (BKP)

Daily, encrypted, kept apart from live, 30 days *(proposed)*; restore tested before launch and every 3 months; full content and media export in readable formats; alert when a backup fails.

## Could-have (1.x, do not build in 1.0)

Site search, light/dark appearance, search-tool verification values, report export.

## Use cases (SRS chapter 12)

UC-01 explore services and projects · UC-02 submit an enquiry · UC-03 sign in · UC-04 publish a project · UC-05 restore an earlier version · UC-06 manage an enquiry · UC-07 arrange the Home page · UC-08 request access/deletion of personal data · UC-09 recover account access.

## Acceptance

Release 1.0 = all Must and Should requirements, meeting the acceptance criteria in SRS section 13.2. Business-objective traceability is in SRS section 13.3.
