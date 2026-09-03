import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { DecisionCompositionModelOutputSchema } from "./schemas";

const composition = {
  title: "Use the west bay",
  summary: [{ type: "text", text: "The west bay has enough capacity.", refs: ["e1"] }],
  context: [],
};

describe("DecisionCompositionModelOutputSchema", () => {
  it("accepts handle-only references", () => {
    expect(Schema.is(DecisionCompositionModelOutputSchema)(composition)).toBe(true);
  });

  it("rejects persisted evidence references", () => {
    expect(
      Schema.is(DecisionCompositionModelOutputSchema)({
        ...composition,
        summary: [
          {
            type: "text",
            text: "The west bay has enough capacity.",
            evidence: [{ type: "evidence", id: "e1" }],
          },
        ],
      }),
    ).toBe(false);
  });
});
