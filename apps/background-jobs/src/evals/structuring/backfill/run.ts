import type { MlScoreOutcome } from "#evals/structuring/assign/mlScorer";
import type { AssignCorpus } from "#evals/structuring/assign/offline";
import type { PipelineReport } from "#evals/structuring/assign/scoreRuns";
import type {
  AssignModel,
  BackfillBatchRecord,
  BackfillRouteLabel,
  BackfillRunOptions,
} from "#evals/structuring/backfill/types";
import type { BackfillUsage } from "#evals/structuring/backfill/usage";
import { Path } from "@effect/platform";
import { STRUCTURING_CONTRACT_VERSION } from "@reintersect/chat-structuring/contract";
import { RULES_VERSION } from "@reintersect/chat-structuring/rules";
import { SCORER_VERSION } from "@reintersect/chat-structuring/scorer";
import { Array, Console, DateTime, Duration, Effect, Option, Ref } from "effect";
import { STRUCTURE_CARD_LOOKAHEAD } from "#chatImport/structure/constants";
import { LIVE_CARD_WINDOW, LOOKAHEAD_LIMIT } from "#circleChat/constants";
import { assignPromptVersion } from "#circleChat/prompts/assign";
import { makeEvalProgress } from "#evals/progress";
import { suiteDirectory, timestampedName, writeRunArtifact } from "#evals/structuring/artifacts";
import { frontierGates, renderGates } from "#evals/structuring/assign/gates";
import { renderHeadline } from "#evals/structuring/assign/headline";
import { loadAssignCorpus } from "#evals/structuring/assign/offline";
import { StructuringIntegrityError } from "#evals/structuring/assign/run";
import { artifactMetrics, scorePipeline, writeGold } from "#evals/structuring/assign/scoreFiles";
import { runBackfillAssign } from "#evals/structuring/backfill/call";
import { announceBackfill } from "#evals/structuring/backfill/plan";
import { replayScript } from "#evals/structuring/backfill/replay";
import { backfillRouteLabel } from "#evals/structuring/backfill/route";
import { renderBackfillUsage, summarizeBackfill } from "#evals/structuring/backfill/usage";
import { peopleOf } from "#evals/structuring/cardTasks/conversation";

export const BACKFILL_MODE = "structuring-assign-backfill";

export const estimateBackfill = Effect.fn("evals.structuring.backfill.estimate")(function* (
  options: BackfillRunOptions,
) {
  const corpus = yield* loadAssignCorpus(options);
  const label = yield* backfillRouteLabel(options.route);

  yield* announceBackfill({ options, corpus, label });
});

interface IdentityOptions {
  readonly options: BackfillRunOptions;
  readonly corpus: AssignCorpus;
  readonly label: BackfillRouteLabel;
}

const backfillIdentity = ({ options, corpus, label }: IdentityOptions) => ({
  corpus: options.corpus,
  corpusVersion: corpus.version,
  ...(options.corpus === "irc" ? { split: options.split } : {}),
  contractVersion: STRUCTURING_CONTRACT_VERSION,
  rulesVersion: RULES_VERSION,
  scorerVersion: SCORER_VERSION,
  retrieval: "tfidf",
  scripts: corpus.scripts.length,
  ...(Array.isNonEmptyReadonlyArray(options.scripts)
    ? { scriptIds: Array.map(corpus.scripts, ({ id }) => id) }
    : {}),
  pipeline: "frontier",
  promptVersion: assignPromptVersion(false),
  promiseActs: false,
  route: {
    kind: label.kind,
    provider: label.provider,
    model: label.model,
    reasoning: label.reasoning,
  },
  backfill: {
    batch: options.batch,
    recheckCap: options.batch,
    streamWindow: options.streamWindow,
    lookahead: LOOKAHEAD_LIMIT,
    cardLookaheadMs: Duration.toMillis(STRUCTURE_CARD_LOOKAHEAD),
    liveCardWindowMs: Duration.toMillis(LIVE_CARD_WINDOW),
    order: "weeks newest first, oldest first inside a week",
  },
  concurrency: options.concurrency,
});

interface HeadlineOptions extends IdentityOptions {
  readonly report: PipelineReport;
  readonly ml: MlScoreOutcome;
  readonly usage: BackfillUsage;
  readonly wallMs: number;
  readonly directory: string;
}

const renderBackfillHeadline = ({
  options,
  corpus,
  label,
  report,
  ml,
  usage,
  wallMs,
  directory,
}: HeadlineOptions) =>
  renderHeadline({
    title: `structuring assign, frontier through the import backfill replay at batch ${options.batch}, ${options.corpus} ${corpus.version}`,
    pipeline: "frontier",
    ml,
    pooled: report.pooled,
    perScript: report.perScript,
    parity: options.parity,
    notes: [
      `route: ${label.kind} ${label.provider} ${label.model}, place ${label.reasoning.place}, recheck ${label.reasoning.recheck}; prompt ${assignPromptVersion(false)} (promise acts off, as the backfill sends)`,
      `replay: per circle, weeks newest first, ${options.batch} messages per place call oldest first, then a recheck of at most ${options.batch} unsettled messages that are unplaced or small talk; a stream window of ${options.streamWindow} lines leaves ${Math.max(0, options.streamWindow - options.batch)} of them for earlier chat on a full batch`,
      `integrity: ${report.violations} placements outside their targets`,
      ...renderBackfillUsage(usage),
      `wall time ${(wallMs / 1000).toFixed(1)} s at concurrency ${options.concurrency}`,
      ...renderGates(
        frontierGates({
          corpus: options.corpus,
          pooled: report.pooled,
          ml,
          violations: report.violations,
        }),
      ),
      `files: ${directory}/{run.json,gold.jsonl,retrieval.frontier.jsonl,predictions.frontier-{final,arrival,recheck}.jsonl}`,
    ],
  });

const integrityProblems = (report: PipelineReport, usage: BackfillUsage) => [
  ...(report.violations > 0
    ? [`${report.violations} placements touched messages outside their targets`]
    : []),
  ...(usage.failed > 0 ? [`${usage.failed} of ${usage.calls} model calls failed`] : []),
  ...(usage.calls === 0 ? ["no model call was made"] : []),
];

export interface RunBackfillOptions<R> {
  readonly options: BackfillRunOptions;
  readonly model: AssignModel<R>;
}

export const runBackfill = Effect.fn("evals.structuring.backfill.run")(function* <R>({
  options,
  model,
}: RunBackfillOptions<R>) {
  const path = yield* Path.Path;

  const corpus = yield* loadAssignCorpus(options);

  yield* announceBackfill({ options, corpus, label: model });

  const ledger = yield* Ref.make<ReadonlyArray<BackfillBatchRecord>>([]);
  const progress = yield* makeEvalProgress(
    `structuring assign backfill at batch ${options.batch}`,
    corpus.scripts.length,
  );
  const [elapsed, runs] = yield* Effect.timed(
    Effect.forEach(
      corpus.scripts,
      (script) =>
        replayScript({
          script,
          retrieve: corpus.retrieve,
          batch: options.batch,
          streamWindow: options.streamWindow,
          place: (batch) => runBackfillAssign({ model, batch, people: peopleOf(script), ledger }),
        }).pipe(
          Effect.map((result) => ({ script, result })),
          Effect.tap(() => progress.step(script.id)),
        ),
      { concurrency: options.concurrency },
    ),
  );
  const selection = { corpus: options.corpus, split: options.split };
  const name = yield* timestampedName(
    `${options.corpus}-frontier-backfill${options.batch}-w${options.streamWindow}`,
  );
  const directory = path.resolve(
    Option.getOrElse(options.out, () => `${suiteDirectory("assign")}/${name}`),
  );

  yield* writeGold({ directory, selection, scripts: corpus.scripts });

  const { report, ml } = yield* scorePipeline({
    directory,
    selection,
    scorerDirectory: options.scorerDirectory,
    runs: { pipeline: "frontier", runs },
  });
  const usage = summarizeBackfill(yield* Ref.get(ledger));
  const wallMs = Duration.toMillis(elapsed);
  const createdAt = yield* DateTime.now;
  const artifactPath = yield* writeRunArtifact({
    directory,
    artifact: {
      mode: BACKFILL_MODE,
      createdAt: DateTime.formatIso(createdAt),
      identity: backfillIdentity({ options, corpus, label: model }),
      metrics: artifactMetrics(ml),
      provisional: { pooled: report.pooled, perScript: report.perScript },
      integrity: { violations: report.violations },
      usage,
      wallMs,
    },
  });

  yield* Console.log(
    renderBackfillHeadline({
      options,
      corpus,
      label: model,
      report,
      ml,
      usage,
      wallMs,
      directory,
    }),
  );

  const problems = integrityProblems(report, usage);

  if (Array.isNonEmptyReadonlyArray(problems)) {
    return yield* new StructuringIntegrityError({
      artifactPath,
      message: Array.join(problems, "; "),
    });
  }

  return artifactPath;
});
