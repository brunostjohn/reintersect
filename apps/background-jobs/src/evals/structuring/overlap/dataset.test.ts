import type { OverlapPair } from "#evals/structuring/overlap/types";
import { describe, expect, it } from "@effect/vitest";
import { Array, Either, Option } from "effect";
import { buildOverlapPair } from "#evals/structuring/overlap/build";
import { overlapBalance, overlapDatasetIssues } from "#evals/structuring/overlap/dataset";
import { OVERLAP_PAIRS } from "#evals/structuring/overlap/pairs";

const pairOf = (overrides: Partial<OverlapPair>): OverlapPair => ({
  id: "funnel-flow",
  scriptId: "step-three-dropoff",
  source: "activation-funnel",
  candidate: "step3-flow",
  at: "s012",
  relation: "same",
  note: "Growth and Design chase the same step 3 drop-off",
  ...overrides,
});

const issuesOf = (pair: OverlapPair) =>
  Either.match(buildOverlapPair(pair), { onLeft: (issues) => issues, onRight: () => [] });

describe("overlap pair set", () => {
  it("has unique ids, buildable cross-circle pairs and every relation", () => {
    expect(overlapDatasetIssues(OVERLAP_PAIRS)).toEqual([]);
  });

  it("stops every Leadership pair at the private circle gate and judges the rest", () => {
    const built = Array.getRights(Array.map(OVERLAP_PAIRS, buildOverlapPair));
    const gates = Array.map(built, ({ pair, gate }) => ({
      leadership: pair.scriptId === "same-topic-two-circles",
      gate: Option.getOrNull(gate),
    }));

    expect(
      Array.dedupe(Array.map(gates, ({ leadership, gate }) => `${leadership}:${gate}`)),
    ).toEqual(expect.arrayContaining(["true:private", "false:null"]));
    expect(Array.every(gates, ({ leadership, gate }) => (gate === "private") === leadership)).toBe(
      true,
    );
    expect(overlapBalance(OVERLAP_PAIRS).gated).toBe(
      Array.filter(gates, ({ leadership }) => leadership).length,
    );
  });

  it("builds the production same_topic prompt from both cards", () => {
    const { input, prompt } = Either.getOrThrow(buildOverlapPair(pairOf({})));

    expect(prompt).toContain("[A] Activation funnel drop-off at onboarding step 3");
    expect(prompt).toContain("[B] Onboarding step 3 invite screen loses people");
    expect(input.a.messageCount).toBe(5);
    expect(input.b.messageCount).toBe(5);
  });

  it("reports a pair inside one circle and a source too thin for the lane", () => {
    expect(
      Array.some(issuesOf(pairOf({ candidate: "welcome-emails", at: "s015" })), (issue) =>
        issue.includes("both sides live in one circle"),
      ),
    ).toBe(true);
    expect(
      Array.some(issuesOf(pairOf({ source: "pricing-test", at: "s022" })), (issue) =>
        issue.includes("the source has fewer than"),
      ),
    ).toBe(true);
  });
});
