import { DecisionExtractionShapeError, DecisionReferenceError } from "@reintersect/decisions";
import { describe, expect, it } from "vitest";
import {
  compositionValidationAttributes,
  extractionValidationAttributes,
} from "#decisions/validationTelemetry";

describe("decision validation telemetry", () => {
  it("classifies extraction failures without retaining source values", () => {
    const attributes = extractionValidationAttributes([
      "evidence[3].sources[0].quote: Quote does not appear verbatim in its cited message",
      'actionItems[2].ownerMemberId: Unknown reference "secret-member-id"',
    ]);

    expect(attributes).toEqual({
      "decision.validation.failure_count": 2,
      "decision.validation.failure_fields": [
        "evidence.*.sources.*.quote",
        "actionItems.*.ownerMemberId",
      ],
      "decision.validation.failure_types": ["quote_mismatch", "unknown_reference"],
    });
    expect(JSON.stringify(attributes)).not.toContain("secret-member-id");
  });

  it("classifies composition reference and shape failures", () => {
    expect(
      compositionValidationAttributes(
        new DecisionReferenceError({ field: "composition.memberId", value: "member-private" }),
      ),
    ).toEqual({
      "decision.validation.failure_count": 1,
      "decision.validation.failure_fields": ["composition.memberId"],
      "decision.validation.failure_types": ["unknown_reference"],
    });
    expect(
      compositionValidationAttributes(
        new DecisionExtractionShapeError({
          field: "composition.segments.2.evidence",
          reason: "The title must fit the limit",
        }),
      ),
    ).toEqual({
      "decision.validation.failure_count": 1,
      "decision.validation.failure_fields": ["composition.segments.*.evidence"],
      "decision.validation.failure_types": ["invariant"],
    });
  });
});
