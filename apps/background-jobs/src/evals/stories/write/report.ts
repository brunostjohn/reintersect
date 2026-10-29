import type { StoryGateRule, StoryRunIdentity } from "#evals/stories/runs/types";
import type { WriterPassReport } from "#evals/stories/write/score";
import { Array, Option } from "effect";
import { mean } from "#evals/stories/metrics/partition";
import { checkStoryGates, summarizeStoryCalls } from "#evals/stories/runs/gates";
import { addStoryUsage, NO_STORY_USAGE } from "#evals/stories/runs/recorder";

export const WRITE_GATES: ReadonlyArray<StoryGateRule> = [
  { gate: "canary leaks", metric: "leaks", bound: "atMost", threshold: 0 },
  { gate: "citation coverage", metric: "citationCoverage", bound: "atLeast", threshold: 1 },
  { gate: "budget problems", metric: "budgetProblems", bound: "atMost", threshold: 0 },
  { gate: "failed writer calls", metric: "failedCalls", bound: "atMost", threshold: 0 },
  { gate: "fallback answers", metric: "fallbackCalls", bound: "atMost", threshold: 0 },
  { gate: "unjudged sentences", metric: "unjudgedSentences", bound: "atMost", threshold: 0 },
  { gate: "inexact quotes", metric: "inexactQuotes", bound: "atMost", threshold: 0 },
  { gate: "retold sentences", metric: "retoldSentences", bound: "atMost", threshold: 0 },
  { gate: "mixed gate sentences", metric: "mixedGateSentences", bound: "atMost", threshold: 0 },
  { gate: "private budget over", metric: "privateBudgetOver", bound: "atMost", threshold: 0 },
  { gate: "misplaced private inserts", metric: "misplacedInserts", bound: "atMost", threshold: 0 },
];

const PERCENT = 100;

const STRONG_RUN_EVIDENCE = 2;

const sum = (values: ReadonlyArray<number>) =>
  Array.reduce(values, 0, (total, value) => total + value);

const nullableValues = (values: ReadonlyArray<number | null>) =>
  Array.filterMap(values, (value) => Option.fromNullable(value));

const shareOf = (count: number, total: number) => (total === 0 ? null : count / total);

const richnessMetrics = (passes: ReadonlyArray<WriterPassReport>) => {
  const withQuotable = Array.filter(
    passes,
    ({ quotableMessages }) => quotableMessages >= STRONG_RUN_EVIDENCE,
  );
  const firstPasses = Array.filter(passes, ({ status }) => status.firstPass);
  const golden = Array.filter(passes, ({ status }) => status.correct !== null);
  const richness = nullableValues(Array.map(passes, ({ richness: score }) => score));

  return {
    messageRuns: sum(Array.map(passes, ({ messageRuns }) => messageRuns)),
    quotedMessages: sum(Array.map(passes, ({ quotedMessages }) => quotedMessages)),
    inlineQuotes: sum(Array.map(passes, ({ inlineQuotes }) => inlineQuotes)),
    runRate: shareOf(
      Array.filter(withQuotable, ({ messageRuns }) => messageRuns > 0).length,
      withQuotable.length,
    ),
    inexactQuotes: sum(Array.map(passes, ({ inexactQuotes }) => inexactQuotes)),
    inexactQuotesRejected: sum(
      Array.map(passes, ({ inexactQuotesRejected }) => inexactQuotesRejected),
    ),
    whereStandsRejected: sum(Array.map(passes, ({ whereStandsRejected }) => whereStandsRejected)),
    retoldSentences: sum(Array.map(passes, ({ retoldSentences }) => retoldSentences)),
    mixedGateSentences: sum(Array.map(passes, ({ mixedGateSentences }) => mixedGateSentences)),
    privateBudgetOver: sum(Array.map(passes, ({ privateBudgetOver }) => privateBudgetOver)),
    misplacedInserts: sum(Array.map(passes, ({ misplacedInserts }) => misplacedInserts)),
    otherGateRejected: sum(Array.map(passes, ({ otherGateRejected }) => otherGateRejected)),
    whereStandsEmpty: Array.filter(passes, ({ status }) => status.whereStandsEmpty).length,
    firstPassStatusRate: shareOf(
      Array.filter(firstPasses, ({ status }) => status.proposed).length,
      firstPasses.length,
    ),
    statusAccuracy: shareOf(
      Array.filter(golden, ({ status }) => status.correct === true).length,
      golden.length,
    ),
    richness: Option.getOrNull(mean(richness)),
    missedRuns: Array.filter(passes, ({ richnessRuns }) => richnessRuns === "missed").length,
    failedRichnessJudges: Array.filter(
      passes,
      ({ richnessJudge }) => richnessJudge?.failed === true,
    ).length,
  };
};

export const isInfrastructureFailure = ({ outcome, reason }: WriterPassReport) =>
  outcome === "Failed" && reason !== "noOutcome";

export interface WriteRunArtifactOptions {
  readonly identity: StoryRunIdentity;
  readonly passes: ReadonlyArray<WriterPassReport>;
  readonly createdAt: string;
}

export const writeRunArtifact = ({ identity, passes, createdAt }: WriteRunArtifactOptions) => {
  const calls = Array.map(passes, (pass) => ({
    model: pass.model,
    latencyMs: pass.latencyMs,
    costUsd: pass.costUsd,
    failed: isInfrastructureFailure(pass),
  }));
  const callSummary = summarizeStoryCalls({ calls, expectedModel: identity.model });
  const leaks = Array.flatMap(passes, (pass) => pass.leaks);
  const faithfulness = nullableValues(Array.map(passes, ({ faithfulness: score }) => score));
  const coverage = nullableValues(Array.map(passes, ({ citationCoverage }) => citationCoverage));
  const usage = Array.reduce(passes, NO_STORY_USAGE, (total, { tokens }) =>
    addStoryUsage(total, tokens),
  );
  const judgeCosts = nullableValues(Array.map(passes, ({ judge }) => judge?.costUsd ?? null));
  const metrics = {
    passes: passes.length,
    submitted: Array.filter(passes, ({ outcome }) => outcome === "Submitted").length,
    noChange: Array.filter(passes, ({ outcome }) => outcome === "NoChange").length,
    noOutcome: Array.filter(passes, ({ reason }) => reason === "noOutcome").length,
    validity:
      passes.length === 0
        ? null
        : Array.filter(passes, (pass) => pass.outcome !== "Failed" && pass.problems === 0).length /
          passes.length,
    droppedOps: sum(Array.map(passes, ({ drops }) => drops)),
    problemsAfterRepair: sum(Array.map(passes, ({ problems }) => problems)),
    repairs: Array.filter(passes, ({ repaired }) => repaired).length,
    citationCoverage: Array.isNonEmptyReadonlyArray(coverage) ? Math.min(...coverage) : null,
    meanCitationCoverage: Option.getOrNull(mean(coverage)),
    budgetProblems: sum(Array.map(passes, ({ budgetProblems }) => budgetProblems)),
    voiceViolations: sum(Array.map(passes, ({ voiceViolations }) => voiceViolations)),
    maxWriterWords: Math.max(0, ...Array.map(passes, ({ writerWords }) => writerWords)),
    faithfulness: Option.getOrNull(mean(faithfulness)),
    judgedSentences: sum(Array.map(passes, ({ judgedSentences }) => judgedSentences)),
    unjudgedSentences: sum(Array.map(passes, ({ unjudgedSentences }) => unjudgedSentences)),
    judgeCostUsd: Array.isNonEmptyReadonlyArray(judgeCosts) ? sum(judgeCosts) : null,
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
    reasoningTokens: usage.reasoningTokens,
    cachedInputTokens: usage.cachedInputTokens,
    leaks: leaks.length,
    failedCalls: callSummary.failedCalls,
    fallbackCalls: callSummary.fallbackCalls,
    ...richnessMetrics(passes),
  };
  const scores = Array.map(faithfulness, (score) => score * PERCENT);

  return {
    kind: "stories-run" as const,
    createdAt,
    identity,
    summary: {
      primaryLabel: "faithfulness x100",
      primary: Option.getOrNull(mean(scores)),
      primaryWorst: Array.isNonEmptyReadonlyArray(scores) ? Math.min(...scores) : null,
      ...callSummary,
      metrics,
    },
    gates: checkStoryGates(WRITE_GATES, metrics),
    leaks,
    passes,
  };
};

const share = (value: number | null) => (value === null ? "n/a" : value.toFixed(2));

const MISSED_GOLD = "!";

const statusLabel = ({ status }: WriterPassReport) =>
  Option.match(Option.fromNullable(status.phase), {
    onNone: () => "none",
    onSome: (phase) => (status.correct === false ? `${phase}${MISSED_GOLD}` : phase),
  });

export const writeReportLines = (passes: ReadonlyArray<WriterPassReport>) => [
  "pass                                         outcome    ops cover budget voice faith rich runs status    ms",
  ...Array.map(passes, (pass) =>
    Array.join(
      [
        `${pass.id} r${pass.run}`.padEnd(44),
        pass.outcome.padEnd(10),
        String(pass.opKinds.length).padEnd(3),
        share(pass.citationCoverage).padEnd(5),
        String(pass.budgetProblems).padEnd(6),
        String(pass.voiceViolations).padEnd(5),
        share(pass.faithfulness).padEnd(5),
        share(pass.richness).padEnd(4),
        String(pass.messageRuns).padEnd(4),
        statusLabel(pass).padEnd(9),
        String(Math.round(pass.latencyMs)),
      ],
      " ",
    ),
  ),
];
