import { describe, expect, it } from "@effect/vitest";
import { promoteDecision } from "./identify.ts";

const THRESHOLDS = { accept: 0.6, suggest: 0.5, margin: 0.05 };

describe("promoteDecision", () => {
  it("confirms a voice that clears accept plus margin", () => {
    expect(
      promoteDecision({
        decision: { kind: "accept", personId: "dana", score: 0.7, runnerUp: 0.3 },
        thresholds: THRESHOLDS,
      }),
    ).toEqual({ resolution: "confirmed", personId: "dana", confidence: 0.7 });
  });

  it("keeps a plain accept as auto, which never carries a member", () => {
    expect(
      promoteDecision({
        decision: { kind: "accept", personId: "dana", score: 0.62, runnerUp: 0.3 },
        thresholds: THRESHOLDS,
      }),
    ).toEqual({ resolution: "auto", personId: "dana", confidence: 0.62 });
  });

  it("leaves a suggestion pending without a person", () => {
    expect(
      promoteDecision({
        decision: { kind: "suggest", personId: "dana", score: 0.55, runnerUp: 0.5 },
        thresholds: THRESHOLDS,
      }),
    ).toEqual({ resolution: "pending", personId: null, confidence: 0.55 });
  });

  it("marks a voice below suggest unknown", () => {
    expect(
      promoteDecision({ decision: { kind: "unknown", bestScore: 0.2 }, thresholds: THRESHOLDS }),
    ).toEqual({ resolution: "unknown", personId: null, confidence: null });
  });
});
