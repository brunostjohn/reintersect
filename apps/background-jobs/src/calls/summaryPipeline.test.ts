import type { CallSummaryGenerate } from "./types";
import { describe, expect, it } from "@effect/vitest";
import {
  type CallSummaryInput,
  type CallSummaryWireGeneration,
  prepareCallSummaryInput,
} from "@reintersect/calls";
import { Effect, Schema } from "effect";
import { summarizePreparedCall } from "./summaryPipeline";

const input: CallSummaryInput = {
  workspaceName: "Reintersect",
  callTitle: "Launch sync",
  callDate: "2026-09-30",
  workspaceEmailDomain: "reintersect.com",
  chat: [],
  participants: [
    { handle: "m1", name: "Bruno", kind: "member", startedTheCall: true, emailDomain: null },
    { handle: "m2", name: "Austin", kind: "member", startedTheCall: false, emailDomain: null },
  ],
  segments: [
    { seq: 0, participantId: "p-bruno", startMs: 0, text: "Leave a note for Fabia." },
    { seq: 1, participantId: "p-bruno", startMs: 4000, text: "I'll send the deck tomorrow." },
  ],
  liveItems: [
    {
      kind: "action",
      seq: 1,
      ownerHandle: "m2",
      ownerSetOnCall: true,
      addresseeName: null,
      text: "Send the deck tomorrow",
    },
  ],
  struckLiveItems: [
    {
      kind: "note",
      seq: 0,
      ownerHandle: null,
      ownerSetOnCall: false,
      addresseeName: "Fabia",
      text: "The pricing page needs the new tiers",
    },
  ],
  participantNames: new Map([["p-bruno", "Bruno"]]),
  durationSeconds: 30,
};

const wire: CallSummaryWireGeneration = {
  topics: [
    {
      title: "Launch",
      purpose: "sync",
      items: [{ kind: "point", text: "The deck goes out tomorrow", details: [], cites: ["s1"] }],
    },
  ],
  nextSteps: [
    { text: "Send the deck", owner: "m1", due: "2026-10-01", cites: ["s1"] },
    { text: "Leave Fabia a note", owner: null, due: null, cites: ["s0"] },
  ],
  purposes: ["sync"],
  counterpart: null,
  headline: "Launch sync",
  overview: { text: "Bruno will send the deck.", cites: ["s1"] },
};

const citingAnUnknownSegment: CallSummaryWireGeneration = {
  ...wire,
  overview: { ...wire.overview, cites: ["s9"] },
};

const answering =
  (draft: CallSummaryWireGeneration): CallSummaryGenerate<unknown, never> =>
  ({ stage, schema }) =>
    Effect.map(Schema.decodeUnknown(schema)(stage === "repair" ? wire : draft), (value) => ({
      value,
      inputTokens: 1,
      outputTokens: 1,
      costUsd: null,
    }));

const correctedSteps = [{ text: "Send the deck", owner: "m2", due: "2026-10-01", cites: ["s1"] }];

describe("summarizePreparedCall", () => {
  it.effect("applies what people corrected on the call to the stored summary only", () =>
    Effect.gen(function* () {
      const outcome = yield* summarizePreparedCall({
        input,
        prepared: prepareCallSummaryInput(input),
        generate: answering(wire),
      });

      if (outcome.status !== "ready") throw new Error(`summary was ${outcome.status}`);

      expect(outcome.repaired).toBe(false);
      expect(outcome.summary.nextSteps).toEqual(correctedSteps);
      expect(outcome.wire.nextSteps).toEqual(wire.nextSteps);
    }),
  );

  it.effect("applies them to a repaired summary too", () =>
    Effect.gen(function* () {
      const outcome = yield* summarizePreparedCall({
        input,
        prepared: prepareCallSummaryInput(input),
        generate: answering(citingAnUnknownSegment),
      });

      if (outcome.status !== "ready") throw new Error(`summary was ${outcome.status}`);

      expect(outcome.repaired).toBe(true);
      expect(outcome.summary.nextSteps).toEqual(correctedSteps);
    }),
  );
});
