# Non-functional requirements, security and compliance

Source: SRS chapter 11 and risks (chapter 15). Targets marked *(proposed)* are unconfirmed (OI-04): keep them as named constants or config so they can change.

## Performance

- NFR-PER-01 **Must** Public pages at p75, mobile and desktop: **LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1**.
- NFR-PER-02 First load of a typical public page ≤ 1.5 MB *(proposed)*.
- NFR-PER-03 95 % of requests answered within 800 ms *(proposed)*. NFR-PER-04 common Dashboard actions ≤ 2 s at p95.
- NFR-PER-05 500 concurrent visitors; NFR-PER-06 500 content items, 5,000 media files, 20,000 enquiries.
- NFR-PER-07 A published change visible within **60 s** *(proposed)*.

## Compatibility and accessibility

- Current and previous major Chrome, Edge, Firefox, Safari (NFR-COM-01).
- **WCAG 2.2 AA** for public site **and** Dashboard (NFR-INT-01). Reduced motion respected. Plain-English labels and messages.
- Enquiry form reachable from any public page in **≤ 3 actions** (NFR-INT-02).
- Failure of optional elements (video, animation, analytics) must not stop reading content or sending an enquiry (NFR-COM-03).
- **Translation-ready** (NFR-INT-05): UI text separable from logic, layouts tolerate longer text and Nepali script. Do not hardcode user-facing strings inside components' logic.

## Reliability

99.5 % monthly availability; RPO ≤ 24 h; RTO ≤ 8 h *(proposed)*; external availability monitoring with owner alert.

## Security (Must unless noted)

- NFR-SEC-01 Protect against the **OWASP Top 10:2025** categories; NFR-SEC-02 verify against **OWASP ASVS 5.0.0 Level 1**, and **Level 2 for authentication, session management and access control** *(proposed)*.
- NFR-SEC-03 **Validate all input; encode all output** for where it is shown.
- NFR-SEC-04 Browser security controls: CSP, anti-framing, etc.
- NFR-SEC-05 **No secrets in code or in pages.**
- NFR-SEC-06 Track third-party components for known vulnerabilities. NFR-SEC-07 critical fixes ≤ 7 days, high ≤ 30 days *(proposed)*.
- NFR-SEC-08 Rate-limit public functions. NFR-SEC-09 *(Should)* independent security test before launch.
- NFR-SAF-01 **Ask for confirmation** before any action that publishes, deletes or exports personal information.

## Maintainability and flexibility

- Separable modules (NFR-MNT-02). Automated tests cover **sign-in, publishing and enquiry submission** (NFR-MNT-03). Test and live environments separate (NFR-MNT-04).
- Deliver source, set-up instructions, operating guide and Owner's user guide (NFR-MNT-01).
- Movable to another host (NFR-FLX-01). New languages, roles and content types addable without replacing content (NFR-FLX-02). **Theme values come from settings, not content** (NFR-FLX-03).

## Legal and compliance (not legal advice)

Support Nepal's Privacy Act 2075 and Individual Privacy Regulation 2077; preserve consent and enquiry records with content and creation time; assess GDPR before serving EU persons; publish only content the Owner has rights to; review Nepal IT/cyber law before each major release. Legal review of notices and consent wording is required before launch (OI-09).

## Risks to keep in mind

RSK-03 enquiry spam (high likelihood) · RSK-04 account takeover · RSK-05 data loss · RSK-06 testimonial used without permission · RSK-07 privacy duties unmet · RSK-08 scope creep (use the later-candidates list; do not add features) · RSK-09 external service fails (degrade gracefully, keep services replaceable).

## Open items affecting the build

| ID | Item | Blocks |
|---|---|---|
| OI-01 | Confirm domain (`pukarman.com.np`) | Design, cookie domain, CORS origins |
| OI-02 | Logo, colours, typefaces | Visual design |
| OI-03 | Services list and whether prices show | Content entry |
| OI-04 | Confirm every *(proposed)* number | Baseline |
| OI-05 | Retention periods with legal adviser | Baseline |
| OI-06 | Which profile sections show | Content entry |
| OI-07 | Notification address and sending domain | Build completion |
| OI-08 | Technical reviewer and legal/privacy adviser | Baseline |
| OI-09 | Legal review of notices and consent wording | Launch |
| OI-10 | Are passkeys required at launch? | Baseline |

Do not guess an open item. Use a clearly named placeholder or config value and tell the owner.
