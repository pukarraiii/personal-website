# Product definition

Source: SRS TP-SRS-001 v1.1 (draft, 26 Dec 2026), chapters 1–5. Where this file and the SRS disagree, the SRS wins; tell the owner.

## What the product is

A **single-owner professional website with a CMS** for **Tarakhuk Pukar** (brand name, confirmed). It presents the owner's brand, profile, services, project portfolio and testimonials, and turns visitors into enquiries.

Two parts:

- **Public Website**: pages any visitor can see, no account.
- **Administration Dashboard (CMS)**: protected area where the Owner creates and publishes content, handles enquiries and configures the site.

Market: Nepal first, global later. Audience: SMEs, individuals and similar organisations. Planned domain `pukarman.com.np` (unconfirmed, OI-01).

## Vision

A fast, accessible, credible personal-brand website that shows services and proven work and makes it easy to start a conversation, structured, controlled and kept current entirely by its Owner.

## User classes

| Class | Access |
|---|---|
| Visitor / Enquirer | Public Website only; no account |
| Owner (Administrator) | Public site, and Dashboard after password + second factor |
| Automated agents (search engines, link previews) | Public pages only |
| Editor | **Not in v1.0**; the permission model must allow adding it later (FR-ACC-06) |

## Out of scope for v1.0

Payments/billing/invoicing, online store, blog, appointment booking, Nepali or any other language (but **ready for translation**), visitor accounts or client portal, multi-tenant use, native mobile apps.

## Constraints that shape every task

- CN-02 Served on the Owner's own domain.
- CN-03 One Owner account, **no public registration**.
- CN-04 No payment or billing function.
- CN-05 Respect privacy and e-transaction law, starting with Nepal.
- CN-06 Interface language is English. CN-07 Logo, colours and typography come from the Owner (not yet supplied, OI-02).
- Operating environment: current and previous major Chrome, Edge, Firefox, Safari; desktop and mobile; screens from **320 CSS px**; touch, pointer, keyboard and screen readers.

## Business rules (every feature must respect these)

- BR-01 Only **Published** content is visible to visitors.
- BR-02 A testimonial, client name or client logo is published only when the Owner has **recorded permission**.
- BR-03 An enquiry is accepted only with **explicit consent**.
- BR-04 Personal information is used only for the purpose stated at collection.
- BR-05 Deleted content stays recoverable in Trash for 30 days (proposed).
- BR-06 Published addresses stay stable; a changed address redirects from the old one.
- BR-07 Testimonials, ratings, statistics and credentials are genuine and supplied by the Owner. **Never invent them, not even as placeholder copy that could ship.**
- BR-08 Prices, when shown, are indicative; no payment is taken.
- BR-09 Only the Owner administers the product in v1.0.

## Business objectives

BO-01 credible, consistent brand; BO-02 grow audience in target segments; BO-05 easy upkeep; BO-07 global readiness (others in SRS chapter 2). Targets are mostly "(proposed)".

## Public site map

Home, About, Services (+ service detail), Portfolio (+ project detail), Testimonials, Contact, legal pages (privacy notice, cookie preferences, terms), owner-defined custom pages (e.g. FAQ), system pages (not found, error, maintenance).

Page anatomy: header (brand mark and name, primary menu, one call to action) → page introduction → ordered content sections → call-to-action band → footer (contact details, social links, legal links, cookie preferences, copyright).

## Experience principles

Clarity first · Mobile first · One obvious next step · Evidence over claims · Accessible by default · Respect for privacy · Consistency · Forgiving administration (drafts, previews, versions, Trash).

## Brand

Name "Tarakhuk Pukar" in header, page titles, sharing cards and system e-mails. TP monogram as header mark and site icon (artwork **to be supplied**). Palette and type system **to be supplied**, applied through settings and meeting contrast rules. Tone: professional, plain, factual English (proposed). Until supplied, use neutral, easily replaced theme tokens; do not invent a brand identity.
