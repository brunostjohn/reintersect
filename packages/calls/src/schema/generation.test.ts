import { describe, expect, it } from "@effect/vitest";
import { Effect, JSONSchema, Schema } from "effect";
import {
  CallSummaryChunkWireGenerationSchema,
  CallSummaryReduceWireGenerationSchema,
  CallSummaryWireGenerationSchema,
} from "./generation";

describe("CallSummaryWireGenerationSchema", () => {
  it("emits JSON schemas without regex patterns and with field descriptions", () => {
    const emitted = [
      JSONSchema.make(CallSummaryWireGenerationSchema),
      JSONSchema.make(CallSummaryChunkWireGenerationSchema),
      JSONSchema.make(CallSummaryReduceWireGenerationSchema),
    ].map((schema) => JSON.stringify(schema));

    expect(emitted.some((json) => json.includes('"pattern"'))).toBe(false);
    expect(emitted[0]).toContain("participant handle");
    expect(emitted[0]).toContain('"maxLength":120');
    expect(emitted[1]).not.toContain("headline");
    expect(emitted[2]).toContain("part topics");
  });

  it.effect("decodes malformed cites, handles and dates for validation to report", () =>
    Effect.gen(function* () {
      const decoded = yield* Schema.decodeUnknown(CallSummaryWireGenerationSchema)({
        topics: [
          {
            title: "Pricing",
            purpose: "assess",
            items: [
              { kind: "figure", label: "Price", value: "$18", statedBy: "Greg", cites: ["s1"] },
            ],
          },
          { title: "Empty", purpose: "decide", items: [] },
        ],
        nextSteps: [{ text: "Send the quote", owner: "Bruno", due: "soon", cites: ["segment 3"] }],
        purposes: ["assess"],
        counterpart: null,
        headline: "Northwind pricing",
        overview: { text: "Covered pricing.", cites: ["s1"] },
      });

      expect(decoded.nextSteps[0]?.owner).toBe("Bruno");
      expect(decoded.topics[1]?.items).toEqual([]);
    }),
  );
});
