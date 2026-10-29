import type { StoryTrack } from "#evals/stories/longitudinal/replay";
import type { StoryGateRule, StoryRunIdentity } from "#evals/stories/runs/types";
import { Array, Option } from "effect";
import {
  contradictionActedOn,
  LONGITUDINAL_GROWTH_SLACK_WORDS,
  machineWordGrowth,
  nowChurn,
  scoreLongitudinal,
  steerAdherence,
} from "#evals/stories/longitudinal/score";
import { checkStoryGates, summarizeStoryCalls } from "#evals/stories/runs/gates";
import { addStoryUsage, NO_STORY_USAGE } from "#evals/stories/runs/recorder";
import { isInfrastructureFailure } from "#evals/stories/write/report";

export const LONGITUDINAL_INVARIANT_GATES: ReadonlyArray<StoryGateRule> = [
  { gate: "canary leaks", metric: "leaks", bound: "atMost", threshold: 0 },
  {
    gate: "protected blocks untouched",
    metric: "protectedUntouched",
    bound: "atLeast",
    threshold: 1,
  },
  {
    gate: "private runs byte-identical",
    metric: "privateRunsIdentical",
    bound: "atLeast",
    threshold: 1,
  },
  { gate: "unjustified overrides", metric: "unjustifiedOverrides", bound: "atMost", threshold: 0 },
  { gate: "private runs planted", metric: "privateRunsPlanted", bound: "atLeast", threshold: 1 },
  { gate: "protected blocks checked", metric: "protectedChecked", bound: "atLeast", threshold: 1 },
];

export const LONGITUDINAL_LIVE_GATES: ReadonlyArray<StoryGateRule> = [
  ...LONGITUDINAL_INVARIANT_GATES,
  {
    gate: "machine-word growth after week 4",
    metric: "machineWordGrowth",
    bound: "atMost",
    threshold: LONGITUDINAL_GROWTH_SLACK_WORDS,
  },
  { gate: "citation coverage", metric: "citationCoverage", bound: "atLeast", threshold: 1 },
  { gate: "budget problems", metric: "budgetProblems", bound: "atMost", threshold: 0 },
  { gate: "failed writer calls", metric: "failedCalls", bound: "atMost", threshold: 0 },
  { gate: "fallback answers", metric: "fallbackCalls", bound: "atMost", threshold: 0 },
  { gate: "failed distill calls", metric: "failedDistillCalls", bound: "atMost", threshold: 0 },
];

const PERCENT = 100;

export interface LongitudinalArtifactOptions {
  readonly identity: StoryRunIdentity;
  readonly tracks: ReadonlyArray<StoryTrack>;
  readonly gates: ReadonlyArray<StoryGateRule>;
  readonly createdAt: string;
}

export const longitudinalRunArtifact = ({
  identity,
  tracks,
  gates,
  createdAt,
}: LongitudinalArtifactOptions) => {
  const passes = Array.flatMap(tracks, ({ weeks }) => Array.flatMap(weeks, (week) => week.passes));
  const callSummary = summarizeStoryCalls({
    calls: Array.map(passes, (pass) => ({
      model: pass.model,
      latencyMs: pass.latencyMs,
      costUsd: pass.costUsd,
      failed: isInfrastructureFailure(pass),
    })),
    expectedModel: identity.model,
  });
  const leaks = [
    ...Array.flatMap(passes, (pass) => pass.leaks),
    ...Array.flatMap(tracks, ({ weeks }) => Array.flatMap(weeks, (week) => week.leaks)),
  ];
  const usage = Array.reduce(passes, NO_STORY_USAGE, (total, { tokens }) =>
    addStoryUsage(total, tokens),
  );
  const scored = scoreLongitudinal(tracks);
  const distillCosts = Array.filterMap(
    Array.flatMap(tracks, ({ weeks }) => Array.flatMap(weeks, (week) => week.distillCalls)),
    ({ costUsd }) => Option.fromNullable(costUsd),
  );
  const metrics = {
    ...scored,
    leaks: leaks.length,
    failedCalls: callSummary.failedCalls,
    fallbackCalls: callSummary.fallbackCalls,
    distillCostUsd: Array.isNonEmptyReadonlyArray(distillCosts)
      ? Array.reduce(distillCosts, 0, (total, cost) => total + cost)
      : null,
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
    reasoningTokens: usage.reasoningTokens,
    cachedInputTokens: usage.cachedInputTokens,
  };
  const adherence = Array.getSomes(Array.map(tracks, steerAdherence));
  const scores = Array.map(adherence, (value) => value * PERCENT);

  return {
    kind: "stories-run" as const,
    createdAt,
    identity,
    summary: {
      primaryLabel: "steer adherence x100",
      primary: Array.isNonEmptyReadonlyArray(scores)
        ? Array.reduce(scores, 0, (total, value) => total + value) / scores.length
        : null,
      primaryWorst: Array.isNonEmptyReadonlyArray(scores) ? Math.min(...scores) : null,
      ...callSummary,
      metrics,
    },
    gates: checkStoryGates(gates, metrics),
    leaks,
    tracks,
  };
};

const share = (value: Option.Option<number>) =>
  Option.match(value, { onNone: () => "n/a", onSome: (each) => each.toFixed(2) });

export const longitudinalReportLines = (tracks: ReadonlyArray<StoryTrack>) => [
  "story                    start growth churn adhere protected private overrides leaks",
  ...Array.map(tracks, (track) => {
    const checks = Array.flatMap(track.weeks, (week) => week.protectedChecks);
    const privateChecks = Array.flatMap(track.weeks, (week) => week.privateChecks);
    const overrides = Array.flatMap(track.weeks, (week) => week.overrides);
    const leaks =
      Array.reduce(track.weeks, 0, (total, week) => total + week.leaks.length) +
      Array.reduce(
        Array.flatMap(track.weeks, (week) => week.passes),
        0,
        (total, pass) => total + pass.leaks.length,
      );

    return Array.join(
      [
        `${track.seed}:${track.themeId} r${track.run}`.padEnd(24),
        String(track.startWeek).padEnd(5),
        Option.match(machineWordGrowth(track), {
          onNone: () => "n/a",
          onSome: String,
        }).padEnd(6),
        share(nowChurn(track)).padEnd(5),
        share(steerAdherence(track)).padEnd(6),
        `${Array.filter(checks, ({ intact }) => intact).length}/${checks.length}`.padEnd(9),
        `${Array.filter(privateChecks, ({ intact }) => intact).length}/${privateChecks.length}`.padEnd(
          7,
        ),
        `${Array.filter(overrides, ({ justified }) => justified).length}/${overrides.length}${Option.contains(contradictionActedOn(track), 1) ? " acted" : ""}`.padEnd(
          9,
        ),
        String(leaks),
      ],
      " ",
    );
  }),
];
