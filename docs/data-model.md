# Data model and retention

Source: SRS chapter 10 (logical model, not a database design). The Prisma schema in `apps/api/prisma/schema.prisma` is the physical design and must satisfy this file.

## Entities

| Entity | Purpose | Key attributes | Personal data |
|---|---|---|---|
| Owner account | Administrator identity | name, e-mail, password verifier, factors | Yes |
| Session | Signed-in period on a device | device, created, expires, revoked | Yes |
| Content item | Page, section, service, project, testimonial or profile entry | type, title, slug, state, dates, order, metadata | Possible |
| Version | Snapshot of a content item | number, content, author, time | Possible |
| Category / tag | Classification | name, slug, type | No |
| Media asset | Image, vector drawing or document | kind, type, original name, size, width and height, alt text, decorative flag, title, caption, stored files (original + WebP sizes), generation, uploaded by | Possible |
| Menu item | Navigation entry | label, target, menu, order | No |
| Redirect | Former-address mapping | old path, new path | No |
| Enquiry | Visitor message | reference, contact, message, service, status, source | Yes |
| Note / reply | Owner's record on an enquiry | text, time, follow-up date | Yes |
| Consent record | Evidence of consent | notice version, purpose, time | Yes |
| Privacy request | Request about personal data | requester, type, date, outcome | Yes |
| Notification | Message issued by the product | event, recipient, delivery status | Yes |
| Audit entry | Record of an action | actor, action, object, time, outcome | Yes |
| Site setting | Configuration value | key, value, changed by, time | Possible |

### Content fields, taxonomy and menus (Phase 4)

Each content type keeps its fields in `content_item.draft` (and the live copy in `content_version.content`); the shapes and limits are in `packages/shared/src/fields/`. Rich text is stored as a small structured document (paragraphs, headings 2 and 3, lists, quotations, bold, italic, links to secure or site addresses, and pictures as `{ "mediaId" }`), never as HTML, and is rebuilt from an allowlist on every save. `content_item.system` marks the locked Home page (slug `home`, created on first start). `category` and `tag` hold project classifications; projects refer to them by id in `categoryIds` and `tagIds`, and merge or delete rewrites both copies in one transaction. `menu_entry` holds the primary and footer menus: exactly one target (a content item or an address), a label of up to 30 characters, a position that is unique within its menu, and a visibility flag. Public output removes private facts (testimonial permission note, an unpermitted photograph, a client name without permission).

### Media asset (Phase 3)

`media_asset`: one row per library item. `files` is a list of the stored files (key, public address, role original or variant, type, width, bytes). Files are stored under `media/{id}/g{generation}/…`; "Replace file" raises the generation, so the address changes and old copies in browsers and caches are never mixed with new ones. `bytes` is the sum of all stored files and drives the storage meter. Content and settings refer to an item as `{ "mediaId": "<uuid>" }`; that shape is defined once in `packages/shared/src/media.ts` (`findMediaRefs`) and is how "where is this used" is answered. Nothing from inside an uploaded file (EXIF, location, camera, author) is kept.

## Integrity rules (all Must unless noted)

- DR-01 Slug unique **within its content type**.
- DR-02 A record in use is not removed without handling its references.
- DR-03 Store date-times in **one unambiguous reference time (UTC)**; show in the site time zone (default Asia/Kathmandu).
- DR-04 Text stored and shown in **Unicode** (Nepali and other scripts preserved).
- DR-05 Money values always carry a **currency code**.
- DR-06 Personal data and backups **encrypted in storage**.
- DR-07 Every record has **created** and **last-changed** timestamps.
- DR-08 Test environments hold **no real enquiry data** unless anonymised.
- DR-09 *(Should)* After a restore, re-apply personal-data deletions made since the backup.

## Retention *(proposed; confirm with legal adviser, OI-05)*

| Data | Keep | Then |
|---|---|---|
| Enquiries, notes, consent records | 24 months after closure or last activity | Delete or anonymise |
| Spam | 30 days | Delete |
| Items in Trash | 30 days | Delete permanently |
| Content versions | At least the last 20 | Remove oldest |
| Session records | 30 days after expiry | Delete |
| Privacy request records | 24 months after closure | Delete or anonymise |
| Audit entries | 12 months | Delete |
| Backups | 30 days | Expire |
| Analytics | 24 months | Delete or aggregate |

Data deleted on request remains in backups until those backups expire. Retention runs **automatically** (FR-PRV-05); keep each period in one configuration location.
