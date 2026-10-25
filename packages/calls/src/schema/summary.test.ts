import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit, Schema } from "effect";
import { CallSummarySchema } from "./summary";

const summary = {
  schemaVersion: 2,
  headline: "  Northwind pricing  ",
  overview: { text: "Northwind walked through pricing and security.", cites: ["s1"] },
  purposes: ["assess", "decide"],
  counterpart: { name: "Northwind" },
  nextSteps: [{ text: "Send the revised quote", owner: "g1", due: "2026-10-02", cites: ["s3"] }],
  topics: [
    {
      title: "Pricing",
      purpose: "assess",
      items: [
        {
          _tag: "figure",
          label: "Price",
          value: "$18 per seat per month",
          statedBy: "g1",
          cites: ["s2"],
        },
        { _tag: "claim", text: "SOC 2 Type II certified", statedBy: "g1", cites: ["s4"] },
        {
          _tag: "question",
          text: "Is there a volume discount?",
          askedBy: "m1",
          answer: { text: "Yes, above 500 seats", by: "g1" },
          cites: ["s5"],
        },
        {
          _tag: "point",
          text: "Billing is annual",
          details: ["Monthly costs more"],
          cites: ["s6"],
        },
      ],
    },
  ],
};

const decode = Schema.decodeUnknown(CallSummarySchema);

describe("CallSummarySchema", () => {
  it.effect("decodes a v2 summary with tagged items and trims text", () =>
    Effect.gen(function* () {
      const decoded = yield* decode(summary);

      expect(decoded.headline).toBe("Northwind pricing");
      expect(decoded.topics[0]?.items.map((item) => item._tag)).toEqual([
        "figure",
        "claim",
        "question",
        "point",
      ]);
    }),
  );

  it.effect("decodes a v3 summary with the participants behind each handle", () =>
    Effect.gen(function* () {
      const decoded = yield* decode({
        ...summary,
        schemaVersion: 3,
        handles: { m1: ["p-bruno", "p-room-voice-0"], g1: ["p-priya"] },
      });

      expect(decoded.handles).toStrictEqual({ m1: ["p-bruno", "p-room-voice-0"], g1: ["p-priya"] });
      expect((yield* decode(summary)).handles).toBeUndefined();
    }),
  );

  it.effect("decodes the credits behind each handle, and summaries written before them", () =>
    Effect.gen(function* () {
      const decoded = yield* decode({
        ...summary,
        schemaVersion: 3,
        handles: { m1: ["p-bruno", "p-room-voice-0"] },
        handleCredits: { m1: ["member-bruno"] },
      });

      expect(decoded.handleCredits).toStrictEqual({ m1: ["member-bruno"] });
      expect(
        (yield* decode({ ...summary, schemaVersion: 3, handles: { m1: ["p-bruno"] } }))
          .handleCredits,
      ).toBeUndefined();
    }),
  );

  it.effect("rejects an empty handle group", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(
        decode({ ...summary, schemaVersion: 3, handles: { m1: [] } }),
      );

      expect(Exit.isFailure(exit)).toBe(true);
    }),
  );

  it.effect("rejects the v1 shape", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(
        decode({
          schemaVersion: 1,
          headline: "Launch",
          overview: { text: "Covered the launch.", cites: ["s1"] },
          keyPoints: [],
          decisions: [],
          actionItems: [],
          openQuestions: [],
        }),
      );

      expect(Exit.isFailure(exit)).toBe(true);
    }),
  );

  it.effect("rejects an empty topic, an unknown purpose and no purposes", () =>
    Effect.gen(function* () {
      const [topic] = summary.topics;
      const exits = yield* Effect.all([
        Effect.exit(decode({ ...summary, topics: [{ ...topic, items: [] }] })),
        Effect.exit(decode({ ...summary, topics: [{ ...topic, purpose: "vibe" }] })),
        Effect.exit(decode({ ...summary, purposes: [] })),
      ]);

      expect(exits.map(Exit.isFailure)).toEqual([true, true, true]);
    }),
  );

  it.effect("rejects an impossible due date and a malformed handle", () =>
    Effect.gen(function* () {
      const [step] = summary.nextSteps;
      const exits = yield* Effect.all([
        Effect.exit(decode({ ...summary, nextSteps: [{ ...step, due: "2026-02-30" }] })),
        Effect.exit(decode({ ...summary, nextSteps: [{ ...step, owner: "Bruno" }] })),
      ]);

      expect(exits.map(Exit.isFailure)).toEqual([true, true]);
    }),
  );

  it.effect("rejects a malformed cite", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(
        decode({ ...summary, overview: { text: "Covered pricing.", cites: ["12"] } }),
      );

      expect(Exit.isFailure(exit)).toBe(true);
    }),
  );
});
