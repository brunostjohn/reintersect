import type { StoriesCorpus } from "#evals/stories/corpus/types";
import type { LeakHit } from "#evals/stories/leaks/scan";
import type { StoryGateRule, StoryRunIdentity } from "#evals/stories/runs/types";
import type { ThemeReplayMetrics } from "#evals/stories/themes/score";
import type { leidenSweep } from "#evals/stories/themes/sweep";
import type { JudgeCallRecord, ReplayState } from "#evals/stories/themes/types";
import { Array, Option, pipe, Record } from "effect";
import { audienceReaders, commonReaderGates } from "#evals/stories/leaks/readers";
import { scanLeaks } from "#evals/stories/leaks/scan";
import { mean } from "#evals/stories/metrics/partition";
import { aggregateMetrics } from "#evals/stories/runs/aggregate";
import { checkStoryGates, summarizeStoryCalls } from "#evals/stories/runs/gates";
import { dominantTheme, unitThemes } from "#evals/stories/themes/lifecycle";

export const THEME_GATES: ReadonlyArray<StoryGateRule> = [
  { gate: "canary leaks", metric: "leaks", bound: "atMost", threshold: 0 },
  {
    gate: "dismissed resurrections",
    metric: "dismissedResurrections",
    bound: "atMost",
    threshold: 0,
  },
  { gate: "dismissal exercised", metric: "dismissalExercised", bound: "atLeast", threshold: 1 },
  { gate: "audience too wide", metric: "audienceTooWide", bound: "atMost", threshold: 0 },
  { gate: "gate exact", metric: "gateExact", bound: "atLeast", threshold: 1 },
  { gate: "failed judge calls", metric: "failedCalls", bound: "atMost", threshold: 0 },
  { gate: "fallback answers", metric: "fallbackCalls", bound: "atMost", threshold: 0 },
];

export interface CountsByKind {
  readonly [kind: string]: number;
}

export interface ThemeSeedReport {
  readonly seed: number;
  readonly run: number;
  readonly metrics: ThemeReplayMetrics;
  readonly leaks: ReadonlyArray<LeakHit>;
  readonly calls: ReadonlyArray<JudgeCallRecord>;
  readonly checks: ReadonlyArray<JudgeCallRecord>;
  readonly events: CountsByKind;
  readonly stories: ReadonlyArray<ReplayStorySummary>;
  readonly sweep: ReturnType<typeof leidenSweep> | null;
  readonly embeddings: ThemeEmbeddingReport | null;
  readonly taskLog: CountsByKind | null;
}

export interface ThemeEmbeddingReport {
  readonly model: string;
  readonly cached: boolean;
  readonly costUsd: number | null;
}

export interface ReplayStorySummary {
  readonly storyId: string;
  readonly roomKey: string;
  readonly standing: string;
  readonly createdWeek: number;
  readonly units: number;
  readonly dominantTheme: string | null;
}

export const titleArtefacts = (corpus: StoriesCorpus, state: ReplayState) =>
  Array.map(state.stories, (story) => ({
    surface: "title" as const,
    label: `seed ${corpus.seed} ${story.storyId} title`,
    readerGates: commonReaderGates(corpus, audienceReaders(corpus, story.audience)),
    text: story.title,
  }));

export const scanReplayTitles = (corpus: StoriesCorpus, state: ReplayState) =>
  scanLeaks({ canaries: corpus.canaries, artefacts: titleArtefacts(corpus, state) });

export const replaySummary = (corpus: StoriesCorpus, state: ReplayState) => {
  const themes = unitThemes(corpus);

  return {
    events: pipe(
      Array.groupBy(state.events, ({ kind }) => kind),
      Record.map((events) => events.length),
    ),
    stories: Array.map(
      state.stories,
      (story): ReplayStorySummary => ({
        storyId: story.storyId,
        roomKey: story.roomKey,
        standing: story.standing,
        createdWeek: story.createdWeek,
        units: story.unitKeys.length,
        dominantTheme: Option.getOrNull(
          Option.map(dominantTheme(story.unitKeys, themes), ({ themeId }) => themeId),
        ),
      }),
    ),
  };
};

export interface ThemeRunArtifactOptions {
  readonly identity: StoryRunIdentity;
  readonly reports: ReadonlyArray<ThemeSeedReport>;
  readonly createdAt: string;
}

const PERCENT = 100;

export const themeRunArtifact = ({ identity, reports, createdAt }: ThemeRunArtifactOptions) => {
  const calls = Array.flatMap(reports, (report) =>
    Array.map([...report.calls, ...report.checks], ({ model, latencyMs, costUsd, failed }) => ({
      model,
      latencyMs,
      costUsd,
      failed,
    })),
  );
  const callSummary = summarizeStoryCalls({ calls, expectedModel: identity.model });
  const leaks = Array.flatMap(reports, (report) => report.leaks);
  const scores = Array.filterMap(reports, (report) =>
    Option.map(Option.fromNullable(report.metrics.storyF1), (f1) => f1 * PERCENT),
  );
  const metrics = {
    ...aggregateMetrics({
      reports: Array.map(reports, (report) => report.metrics),
      sums: [
        "dismissedResurrections",
        "promotions",
        "splitThemes",
        "audienceTooWide",
        "crossRoomOwnGate",
      ],
      minimums: ["dismissalExercised", "gateExact"],
    }),
    embeddingCostUsd: Array.reduce(
      reports,
      0,
      (total, { embeddings }) => total + (embeddings?.costUsd ?? 0),
    ),
    leaks: leaks.length,
    failedCalls: callSummary.failedCalls,
    fallbackCalls: callSummary.fallbackCalls,
  };

  return {
    kind: "stories-run" as const,
    createdAt,
    identity,
    summary: {
      primaryLabel: "story F1 x100",
      primary: Option.getOrNull(mean(scores)),
      primaryWorst: Array.isNonEmptyReadonlyArray(scores) ? Math.min(...scores) : null,
      ...callSummary,
      metrics,
    },
    gates: checkStoryGates(THEME_GATES, metrics),
    leaks,
    reports,
  };
};

const formatShare = (value: number | null) => (value === null ? "n/a" : value.toFixed(2));

export const themeReportLines = (reports: ReadonlyArray<ThemeSeedReport>) => [
  "seed run  F1    recall precision assignP assignR purity decoyRate promotions resurrected",
  ...Array.map(reports, ({ seed, run, metrics }) =>
    Array.join(
      [
        String(seed).padEnd(4),
        String(run).padEnd(4),
        formatShare(metrics.storyF1).padEnd(5),
        formatShare(metrics.storyRecall).padEnd(6),
        formatShare(metrics.storyPrecision).padEnd(9),
        formatShare(metrics.assignmentPrecision).padEnd(7),
        formatShare(metrics.assignmentRecall).padEnd(7),
        formatShare(metrics.purity).padEnd(6),
        formatShare(metrics.decoyStoryRate).padEnd(9),
        String(metrics.promotions).padEnd(10),
        String(metrics.dismissedResurrections),
      ],
      " ",
    ),
  ),
  ...Array.map(
    reports,
    ({ seed, run, checks, events }) =>
      `same-run check (seed ${seed}, run ${run}): ${checks.length} calls, ${Array.filter(checks, ({ failed }) => failed).length} failed, ${events.folded ?? 0} new stories folded`,
  ),
  ...Array.flatMap(reports, ({ seed, run, sweep }) =>
    sweep === null
      ? []
      : [
          `leiden sweep (seed ${seed}, run ${run}): ${Array.join(
            Array.map(
              sweep.byResolution,
              ({ resolution, meanStability, meanGoldAri, stableRooms, rooms }) =>
                `γ ${resolution} stability ${formatShare(meanStability)} goldARI ${formatShare(meanGoldAri)} stable ${stableRooms}/${rooms}`,
            ),
            "; ",
          )}`,
        ],
  ),
];
