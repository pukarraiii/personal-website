import { describe, expect, it } from "vitest";
import { CONTENT_STATES, ENQUIRY_STATUSES } from "./enums.js";

describe("enums match the SRS", () => {
  it("has the five content states", () => {
    expect(CONTENT_STATES).toEqual(["DRAFT", "SCHEDULED", "PUBLISHED", "UNPUBLISHED", "TRASH"]);
  });
  it("has the six enquiry statuses", () => {
    expect(ENQUIRY_STATUSES).toHaveLength(6);
  });
});
