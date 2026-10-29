import type { LeakHit } from "#evals/stories/leaks/scan";
import type { StoryRunHeader } from "#evals/stories/runs/types";
import { Array, Console, Effect, Option, Record } from "effect";
import { failOnLeaks } from "#evals/stories/leaks/scan";
import { writeStoryArtifact } from "#evals/stories/runs/artifacts";
import { renderStoryGates, storyGateFailures } from "#evals/stories/runs/gates";
import { StoriesGateFailedError } from "#evals/stories/runs/types";

export interface FinishStoryRunOptions {
  readonly artifact: StoryRunHeader;
  readonly name: string;
  readonly lines: ReadonlyArray<string>;
}

const formatNumber = (value: number | null) => {
  if (value === null) return "n/a";

  return Number.isInteger(value) ? String(value) : value.toFixed(3);
};

const costText = ({ identity, summary }: StoryRunHeader) => {
  if (identity.provider === "AnthropicClaudeCode" || identity.provider === "OpenAICodex") {
    return "$0 (subscription)";
  }

  return summary.costUsd === null ? "unknown" : `$${summary.costUsd.toFixed(4)}`;
};

export const renderRunSummary = (header: StoryRunHeader) => [
  `stories ${header.identity.suite} ${header.identity.mode}: ${header.identity.stage} ${header.identity.provider} ${header.identity.model} (${header.identity.reasoning}), corpus ${header.identity.corpusVersion}, seeds ${Array.join(Array.map(header.identity.seeds, String), ",")}, runs ${header.identity.runs}`,
  ...Option.toArray(
    Option.map(
      Option.fromNullable(header.identity.judge),
      (judge) => `  judge ${judge.provider} ${judge.model} (${judge.reasoning})`,
    ),
  ),
  `  ${header.summary.primaryLabel}: ${formatNumber(header.summary.primary)} (worst ${formatNumber(header.summary.primaryWorst)})`,
  `  calls ${header.summary.calls}, failed ${header.summary.failedCalls}, fallback ${header.summary.fallbackCalls}, p50 ${formatNumber(header.summary.latencyP50Ms)} ms, p95 ${formatNumber(header.summary.latencyP95Ms)} ms, cost ${costText(header)}`,
  ...Array.map(
    Record.toEntries(header.summary.metrics),
    ([metric, value]) => `  ${metric}: ${formatNumber(value)}`,
  ),
];

const leakLines = (leaks: ReadonlyArray<LeakHit>) =>
  Array.match(leaks, {
    onEmpty: () => ["leaks: none"],
    onNonEmpty: (hits) => [
      `leaks: ${hits.length} HARD FAIL`,
      ...Array.map(hits, ({ token, surface, label }) => `  ${token} in ${surface} ${label}`),
    ],
  });

export const finishStoryRun = Effect.fn("evals.stories.finishRun")(function* ({
  artifact,
  name,
  lines,
}: FinishStoryRunOptions) {
  const artifactPath = yield* writeStoryArtifact({
    suite: artifact.identity.suite,
    name,
    artifact,
  });

  yield* Console.log(
    Array.join(
      [
        ...renderRunSummary(artifact),
        ...lines,
        ...leakLines(artifact.leaks),
        ...renderStoryGates(artifact.gates),
        `artifact: ${artifactPath}`,
      ],
      "\n",
    ),
  );
  yield* failOnLeaks(artifact.leaks);

  const failures = storyGateFailures(artifact.gates);

  yield* Option.match(Option.liftPredicate(failures, Array.isNonEmptyReadonlyArray), {
    onNone: () => Effect.void,
    onSome: (failed) =>
      Effect.fail(
        new StoriesGateFailedError({
          artifactPath,
          failures: failed,
          message: `stories ${artifact.identity.suite} failed ${failed.length} gate(s):\n${Array.join(failed, "\n")}`,
        }),
      ),
  });

  return artifactPath;
});
