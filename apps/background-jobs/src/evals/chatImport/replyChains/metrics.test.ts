import type { CaseResult, RunResult } from "#evals/chatImport/replyChains/types";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import {
  pooledScore,
  recommendThresholds,
  scoreCases,
  signalSeparation,
  sweepThresholds,
} from "#evals/chatImport/replyChains/metrics";

const THRESHOLDS = { conversationMin: 0.5, smallTalkMax: 0.5, substanceMin: 0 };

const result = (id: string, promote: boolean, conversation: number | null): CaseResult => ({
  id,
  category: promote ? "questionAnswer" : "banter",
  promote,
  hard: false,
  answers:
    conversation === null
      ? null
      : { conversation, smallTalk: 1 - conversation, substance: conversation },
  failure: conversation === null ? "TypeSafeServerCause" : null,
  model: conversation === null ? null : "jev-test",
  inputTokens: conversation === null ? 0 : 100,
  latencyMs: conversation === null ? 0 : 120,
});

const RUN: RunResult = {
  run: 1,
  cases: [
    result("pos-high", true, 0.95),
    result("pos-mid", true, 0.65),
    result("pos-low", true, 0.35),
    result("neg-low", false, 0.05),
    result("neg-mid", false, 0.55),
    result("failed", true, null),
  ],
};

describe("reply chain metrics", () => {
  it("scores promote decisions and lists misses by case id", () => {
    expect(scoreCases(RUN.cases, THRESHOLDS)).toEqual({
      answered: 5,
      failed: 1,
      truePositives: 2,
      trueNegatives: 1,
      falsePositives: ["neg-mid"],
      falseNegatives: ["pos-low"],
      precision: 2 / 3,
      recall: 2 / 3,
      f1: 2 / 3,
    });
  });

  it("pools runs and recommends the best recall that keeps precision", () => {
    const runs = [RUN, { ...RUN, run: 2 }];
    const sweep = sweepThresholds(runs);
    const recommended = recommendThresholds(sweep);

    expect(pooledScore(runs, THRESHOLDS).falsePositives).toEqual(["neg-mid", "neg-mid"]);
    expect(Option.map(recommended, ({ thresholds }) => thresholds.conversationMin)).toEqual(
      Option.some(0.6),
    );
    expect(Option.map(recommended, ({ score }) => score.recall)).toEqual(Option.some(2 / 3));
  });

  it("measures how well each signal separates promote from keep", () => {
    expect(signalSeparation([RUN]).conversation).toBe(5 / 6);
  });
});
