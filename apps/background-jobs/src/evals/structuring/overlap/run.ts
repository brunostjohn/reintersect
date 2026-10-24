import type { ProviderRoute } from "#circleChat/route/types";
import type { PlannedCall } from "#evals/structuring/frontier/estimate";
import type { LaneRescoreOptions, LaneRunOptions } from "#evals/structuring/lanes/types";
import type { OverlapRunIdentity, OverlapRunRow } from "#evals/structuring/overlap/artifact";
import type { BuiltOverlapPair } from "#evals/structuring/overlap/types";
import { CORPUS_VERSION } from "@reintersect/chat-structuring/corpus";
import { Array, Cause, Console, Duration, Effect, Exit, Option } from "effect";
import {
  SameTopicAnswerSchema,
  STRUCTURING_SAME_TOPIC_PROMPT_VERSION,
} from "#circleChat/proactive/prompts";
import { readJsonFixture } from "#evals/corpus";
import { suiteDirectory, timestampedName, writeRunArtifact } from "#evals/structuring/artifacts";
import { callModel, FRONTIER_CONCURRENCY } from "#evals/structuring/frontier/call";
import { gatePaidRun } from "#evals/structuring/frontier/estimate";
import { issueLines, promptTokens, requireCleanDataset } from "#evals/structuring/lanes/shared";
import { OVERLAP_RUN_MODE, OverlapRunArtifactSchema } from "#evals/structuring/overlap/artifact";
import { buildOverlapPair } from "#evals/structuring/overlap/build";
import { overlapBalance, overlapDatasetIssues } from "#evals/structuring/overlap/dataset";
import { OVERLAP_PAIRS, OVERLAP_PAIRS_VERSION } from "#evals/structuring/overlap/pairs";
import {
  OVERLAP_SUBSTITUTION_NOTE,
  overlapIdentityLine,
  overlapVersionWarnings,
  renderOverlapBalance,
  renderOverlapReport,
} from "#evals/structuring/overlap/report";
import { overlapReportOf } from "#evals/structuring/overlap/score";
import { loadEvalRoute } from "#evals/structuring/routes";

const OVERLAP_CALL_LABEL = "overlap same_topic";

const OVERLAP_PROMPT_NAME = "circle_chat_same_topic";

const OVERLAP_OUTPUT_TOKENS = 40;

const FAILURE_TEXT_MAX = 600;

const plannedCall =
  (route: ProviderRoute) =>
  ({ prompt }: BuiltOverlapPair): PlannedCall => ({
    label: OVERLAP_CALL_LABEL,
    model: route.model,
    reasoning: route.reasoning,
    prompt,
    outputTokens: OVERLAP_OUTPUT_TOKENS,
  });

const builtPairs = () => Array.getRights(Array.map(OVERLAP_PAIRS, buildOverlapPair));

const judgedPairs = (pairs: ReadonlyArray<BuiltOverlapPair>) =>
  Array.filter(pairs, ({ gate }) => Option.isNone(gate));

const plannedOverlap = Effect.gen(function* () {
  const route = yield* loadEvalRoute("same_topic");

  yield* requireCleanDataset({ suite: "overlap", issues: overlapDatasetIssues(OVERLAP_PAIRS) });

  const pairs = builtPairs();

  return { route, pairs, calls: Array.map(judgedPairs(pairs), plannedCall(route)) };
});

export const runOverlapDryRun = Effect.gen(function* () {
  const route = yield* loadEvalRoute("same_topic");

  const issues = overlapDatasetIssues(OVERLAP_PAIRS);
  const calls = Array.map(judgedPairs(builtPairs()), plannedCall(route));

  yield* Console.log(
    Array.join(
      [
        `structuring overlap dry-run: pairs ${OVERLAP_PAIRS_VERSION} on corpus ${CORPUS_VERSION}, same_topic prompt ${STRUCTURING_SAME_TOPIC_PROMPT_VERSION}, ${route.provider} ${route.model} at ${route.reasoning} reasoning`,
        ...renderOverlapBalance(overlapBalance(OVERLAP_PAIRS)),
        `planned: ${calls.length} judge calls, about ${promptTokens(calls)} input tokens; overlap run without --allow-paid prints the priced estimate`,
        ...issueLines(issues),
        `no model was called; ${OVERLAP_SUBSTITUTION_NOTE}`,
      ],
      "\n",
    ),
  );

  yield* requireCleanDataset({ suite: "overlap", issues });
});

export const estimateOverlapRun = Effect.flatMap(plannedOverlap, ({ calls }) =>
  gatePaidRun({ calls, allowPaid: false }),
);

const emptyRow = (pairId: string): OverlapRunRow => ({
  pairId,
  outcome: "failed",
  gate: null,
  relation: null,
  confidence: null,
  costUsd: null,
  latencyMs: null,
  failure: null,
});

const judgePair = (route: ProviderRoute) => (built: BuiltOverlapPair) =>
  Option.match(built.gate, {
    onSome: (reason) =>
      Effect.succeed<OverlapRunRow>({ ...emptyRow(built.pair.id), outcome: "gated", gate: reason }),
    onNone: () =>
      callModel({
        call: plannedCall(route)(built),
        schema: SameTopicAnswerSchema,
        promptName: OVERLAP_PROMPT_NAME,
        promptVersion: STRUCTURING_SAME_TOPIC_PROMPT_VERSION,
      }).pipe(
        Effect.timed,
        Effect.exit,
        Effect.map((exit) =>
          Exit.match(exit, {
            onFailure: (cause): OverlapRunRow => ({
              ...emptyRow(built.pair.id),
              failure: Cause.pretty(cause).slice(0, FAILURE_TEXT_MAX),
            }),
            onSuccess: ([elapsed, response]): OverlapRunRow => ({
              ...emptyRow(built.pair.id),
              outcome: "judged",
              relation: response.value.relation,
              confidence: response.value.confidence,
              costUsd: response.costUsd,
              latencyMs: Duration.toMillis(elapsed),
            }),
          }),
        ),
      ),
  });

export const runOverlapPaid = Effect.fn("evals.structuring.overlap.run")(function* (
  options: LaneRunOptions,
) {
  const { route, pairs, calls } = yield* plannedOverlap;

  yield* gatePaidRun({ calls, allowPaid: options.allowPaid });

  const rows = yield* Effect.forEach(pairs, judgePair(route), {
    concurrency: FRONTIER_CONCURRENCY,
  });
  const identity: OverlapRunIdentity = {
    pairsVersion: OVERLAP_PAIRS_VERSION,
    corpusVersion: CORPUS_VERSION,
    promptVersion: STRUCTURING_SAME_TOPIC_PROMPT_VERSION,
    provider: route.provider,
    model: route.model,
    reasoning: route.reasoning,
  };
  const report = overlapReportOf({ pairs: OVERLAP_PAIRS, rows });
  const name = yield* timestampedName("overlap");
  const artifact = yield* writeRunArtifact({
    directory: Option.getOrElse(options.out, () => `${suiteDirectory("overlap")}/${name}`),
    artifact: { mode: OVERLAP_RUN_MODE, identity, integrity: report.integrity, rows },
  });

  yield* Console.log(
    Array.join(
      [
        `structuring overlap run: ${overlapIdentityLine(identity)}`,
        ...renderOverlapReport(report),
        `artifact ${artifact}`,
        OVERLAP_SUBSTITUTION_NOTE,
      ],
      "\n",
    ),
  );

  return report;
});

export const rescoreOverlapRun = Effect.fn("evals.structuring.overlap.rescore")(function* ({
  artifact,
}: LaneRescoreOptions) {
  const { identity, rows } = yield* readJsonFixture(artifact, OverlapRunArtifactSchema);

  const report = overlapReportOf({ pairs: OVERLAP_PAIRS, rows });

  yield* Console.log(
    Array.join(
      [
        `structuring overlap rescore ${artifact}: ${overlapIdentityLine(identity)}`,
        ...overlapVersionWarnings(identity),
        ...renderOverlapReport(report),
        "no model was called",
      ],
      "\n",
    ),
  );

  return report;
});
