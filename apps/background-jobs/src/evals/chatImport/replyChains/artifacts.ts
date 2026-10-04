import type { ReplyChainSummary } from "#evals/chatImport/replyChains/report";
import type { ReplyChainArtifact, ThresholdFlags } from "#evals/chatImport/replyChains/types";
import { Array, Effect, Option } from "effect";
import { renderSummary, summarizeArtifact } from "#evals/chatImport/replyChains/report";
import { resolveThresholds } from "#evals/chatImport/replyChains/run";
import { ReplyChainArtifactSchema } from "#evals/chatImport/replyChains/types";
import { readJsonFixture } from "#evals/corpus";
import { renderColumns } from "#evals/slack/grouping/columns";

interface RescoreOptions {
  readonly path: string;
  readonly flags: ThresholdFlags;
}

export const rescoreReplyChainRun = Effect.fn("evals.chatImport.replyChains.rescore")(function* ({
  path,
  flags,
}: RescoreOptions) {
  const artifact = yield* readJsonFixture(path, ReplyChainArtifactSchema);

  return renderSummary(
    artifact,
    summarizeArtifact(artifact, resolveThresholds(flags, artifact.identity.thresholds)),
  );
});

const COMPARED: ReadonlyArray<readonly [string, (summary: ReplyChainSummary) => number | null]> = [
  ["precision", ({ pooled }) => pooled.precision],
  ["recall", ({ pooled }) => pooled.recall],
  ["f1", ({ pooled }) => pooled.f1],
  ["false positives", ({ pooled }) => pooled.falsePositives.length],
  ["false negatives", ({ pooled }) => pooled.falseNegatives.length],
  ["failed answers", ({ pooled }) => pooled.failed],
  ["AUC conversation", ({ separation }) => separation.conversation],
  ["AUC not small talk", ({ separation }) => separation.notSmallTalk],
  ["AUC substance", ({ separation }) => separation.substance],
  ["mean input tokens", ({ usage }) => usage.meanInputTokens],
  ["latency p50 ms", ({ usage }) => usage.latencyP50Ms],
  ["latency p95 ms", ({ usage }) => usage.latencyP95Ms],
  [
    "recommended recall",
    ({ recommended }) =>
      Option.getOrNull(
        Option.flatMap(recommended, ({ score }) => Option.fromNullable(score.recall)),
      ),
  ],
];

const format = (value: number | null) => {
  if (value === null) return "n/a";

  return Number.isInteger(value) ? String(value) : value.toFixed(3);
};

const delta = (before: number | null, after: number | null) => {
  if (before === null || after === null) return "n/a";

  const change = after - before;

  return `${change > 0 ? "+" : ""}${format(change)}`;
};

const identityDifferences = (baseline: ReplyChainArtifact, candidate: ReplyChainArtifact) =>
  Array.filterMap(
    [
      ["corpus version", baseline.identity.corpusVersion === candidate.identity.corpusVersion],
      [
        "questions version",
        baseline.identity.questionsVersion === candidate.identity.questionsVersion,
      ],
      ["model", baseline.identity.model === candidate.identity.model],
      ["seed", baseline.identity.seed === candidate.identity.seed],
    ] as const,
    ([name, same]) => Option.liftPredicate(name, () => !same),
  );

interface CompareOptions {
  readonly baseline: string;
  readonly candidate: string;
}

export const compareReplyChainRuns = Effect.fn("evals.chatImport.replyChains.compare")(function* ({
  baseline,
  candidate,
}: CompareOptions) {
  const [left, right] = yield* Effect.all([
    readJsonFixture(baseline, ReplyChainArtifactSchema),
    readJsonFixture(candidate, ReplyChainArtifactSchema),
  ]);
  const before = summarizeArtifact(left, left.identity.thresholds);
  const after = summarizeArtifact(right, right.identity.thresholds);
  const differences = identityDifferences(left, right);

  return Array.join(
    [
      `baseline   ${baseline}`,
      `candidate  ${candidate}`,
      ...Array.map(
        Option.toArray(Option.liftPredicate(differences, Array.isNonEmptyReadonlyArray)),
        (names) =>
          `warning: the runs differ in ${Array.join(names, ", ")}; read the deltas as two configurations, not one change`,
      ),
      ...renderColumns([
        ["metric", "baseline", "candidate", "delta"],
        ...Array.map(COMPARED, ([label, read]) => [
          label,
          format(read(before)),
          format(read(after)),
          delta(read(before), read(after)),
        ]),
      ]),
    ],
    "\n",
  );
});
