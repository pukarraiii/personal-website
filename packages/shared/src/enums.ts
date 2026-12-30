// Mirrors SRS FR-CNT-01 and FR-ENQ-03 exactly.
export const CONTENT_STATES = ["DRAFT", "SCHEDULED", "PUBLISHED", "UNPUBLISHED", "TRASH"] as const;
export type ContentState = (typeof CONTENT_STATES)[number];

// Mirrors the SRS data model: "Page, section, service, project, testimonial or profile entry".
export const CONTENT_TYPES = [
  "SERVICE",
  "PROJECT",
  "TESTIMONIAL",
  "PROFILE_ENTRY",
  "PAGE",
  "HOME_SECTION",
] as const;
export type ContentType = (typeof CONTENT_TYPES)[number];

export const ENQUIRY_STATUSES = [
  "NEW",
  "IN_PROGRESS",
  "REPLIED",
  "CLOSED",
  "SPAM",
  "ARCHIVED",
] as const;
export type EnquiryStatus = (typeof ENQUIRY_STATUSES)[number];
