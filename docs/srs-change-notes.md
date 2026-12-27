# SRS change notes

Deviations from SRS TP-SRS-001 v1.1 chosen during the `professional-app` build. The SRS itself is **not edited**. Each note needs the Product owner's approval under the SRS change control; the status column shows where it stands. These notes affect only chapter 17 (informative architecture). The SRS document itself has not been edited, so update it at its next revision.

| ID | Date | SRS reference | SRS says | Build uses | Reason | Requirements affected | Status |
|---|---|---|---|---|---|---|---|
| SCN-01 | 2026-12-26 | Ch. 17, Environments and deployment, Development database | "A separate Neon branch with test data" | PostgreSQL in a local Docker container (Compose) with test data. Production stays on the Neon production branch. | Owner decision: run development locally with Docker, with no network dependency or shared dev database | None. NFR-MNT-04 (test and live separate) and DR-08 (no real enquiry data in test) still hold, and are easier to meet | **Approved** by the Owner, 2026-12-26 |
| SCN-02 | 2026-12-26 | Ch. 17, Environments (mail not specified for development) | Development e-mail not described | Mail-catcher container in local development so no real mail is sent | Prevents test e-mail reaching real people | None. FR-NTF-* behaviour is tested against the catcher | **Approved** by the Owner, 2026-12-26 |

## Not changed

Production hosting (Vercel, Render, Neon), the three-tier architecture, Better Auth, Resend, Vercel Blob and the GitHub Actions backup are as in the SRS. The SRS items marked *(proposed)* or still open are tracked in [quality-and-security.md](quality-and-security.md).

## How to add a note

Add a row with the next SCN number, the SRS section, what it says, what we use instead, the reason, and the requirement IDs affected. Never mark a note approved without the owner saying so.
