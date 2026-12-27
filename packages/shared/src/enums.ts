// Mirrors SRS FR-CNT-01 and FR-ENQ-03 exactly.
export const CONTENT_STATES = ["DRAFT", "SCHEDULED", "PUBLISHED", "UNPUBLISHED", "TRASH"] as const;
export type ContentState = (typeof CONTENT_STATES)[number];

export const ENQUIRY_STATUSES = [
  "NEW",
  "IN_PROGRESS",
  "REPLIED",
  "CLOSED",
  "SPAM",
  "ARCHIVED",
] as const;
export type EnquiryStatus = (typeof ENQUIRY_STATUSES)[number];
