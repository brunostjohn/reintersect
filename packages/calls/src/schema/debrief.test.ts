import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit, Schema } from "effect";
import { CallDebriefSchema, isCallDebriefEmpty } from "./debrief";

const stored = {
  schemaVersion: 1,
  lede: { text: " Northwind raised the seat price since Sep 2. ", cites: ["mem_price1", "s4"] },
  annotations: [
    {
      target: { _tag: "item", topic: 0, item: 1 },
      kind: "changed",
      text: "Up from $15 per seat quoted on Sep 2.",
      cites: ["mem_price1", "s4"],
    },
    {
      target: { _tag: "nextStep", index: 0 },
      kind: "history",
      text: "First promised on Sep 2.",
      cites: ["mem_soc2"],
    },
  ],
  carried: [
    {
      memoryId: "soc2",
      side: "them",
      text: "Alex sends the SOC 2 report.",
      due: "2026-09-20",
      overdue: true,
      source: { callId: "call_1", at: "2026-09-02T15:00:00.000Z" },
    },
  ],
};

describe("CallDebriefSchema", () => {
  it.effect("decodes the stored JSON, trims text and reads the source time as a date", () =>
    Effect.gen(function* () {
      const decoded = yield* Schema.decodeUnknown(CallDebriefSchema)(stored);

      expect(decoded.lede?.text).toBe("Northwind raised the seat price since Sep 2.");
      expect(decoded.carried[0]?.source.at).toStrictEqual(new Date("2026-09-02T15:00:00.000Z"));
      expect(yield* Schema.encode(CallDebriefSchema)(decoded)).toMatchObject({
        carried: [{ source: { at: "2026-09-02T15:00:00.000Z" } }],
      });
    }),
  );

  it.effect.each([
    { label: "a cite that is neither a segment nor a memory", override: { cites: ["12"] } },
    { label: "an annotation without cites", override: { cites: [] } },
    { label: "five cites", override: { cites: ["s1", "s2", "s3", "s4", "mem_a"] } },
    { label: "an unknown kind", override: { kind: "judgment" } },
    { label: "a fractional target", override: { target: { _tag: "item", topic: 0.5, item: 1 } } },
  ])("rejects $label", ({ override }) =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(
        Schema.decodeUnknown(CallDebriefSchema)({
          ...stored,
          annotations: [{ ...stored.annotations[0], ...override }],
        }),
      );

      expect(Exit.isFailure(exit)).toBe(true);
    }),
  );

  it.effect("tells an empty debrief apart from one that only carries open items", () =>
    Effect.gen(function* () {
      const decoded = yield* Schema.decodeUnknown(CallDebriefSchema)(stored);

      expect(isCallDebriefEmpty({ ...decoded, lede: null, annotations: [], carried: [] })).toBe(
        true,
      );
      expect(isCallDebriefEmpty({ ...decoded, lede: null, annotations: [] })).toBe(false);
    }),
  );
});
