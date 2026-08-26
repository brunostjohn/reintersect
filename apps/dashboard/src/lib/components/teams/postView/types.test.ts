import { describe, expect, it } from "vitest";
import { asDecisionRunRecord, asPublishedDecisionRecord } from "./types";

describe("decision post records", () => {
  it("normalizes unloaded Zero relationships to null", () => {
    expect(asDecisionRunRecord(undefined)).toBeNull();
    expect(asPublishedDecisionRecord(undefined)).toBeNull();
  });
});
