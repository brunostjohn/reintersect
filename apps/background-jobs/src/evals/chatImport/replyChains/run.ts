import type { ReplyChainThresholds } from "#chatImport/replyChains/questions";
import type {
  CaseResult,
  ReplyChainCase,
  RunFlags,
  ThresholdFlags,
} from "#evals/chatImport/replyChains/types";
import { FileSystem, Path } from "@effect/platform";
import { Array, Clock, Console, DateTime, Effect, Option, RateLimiter, Schema } from "effect";
import {
  CHAT_IMPORT_GROUPING_JEV_CONCURRENCY,
  CHAT_IMPORT_GROUPING_JEV_REQUESTS_PER_SECOND,
} from "#chatImport/grouping/config";
import { buildReplyChains } from "#chatImport/replyChains/chains";
import { askJevAboutChain } from "#chatImport/replyChains/jev";
import {
  REPLY_CHAIN_QUESTIONS_VERSION,
  REPLY_CHAIN_THRESHOLDS,
  replyChainJevModel,
} from "#chatImport/replyChains/questions";
import { replyChainState } from "#chatImport/replyChains/state";
import {
  caseChannel,
  caseDetails,
  caseRows,
  REPLY_CHAIN_CASES,
  REPLY_CHAIN_CORPUS_VERSION,
} from "#evals/chatImport/replyChains/corpus";
import { PRECISION_FLOOR } from "#evals/chatImport/replyChains/metrics";
import { renderSummary, summarizeArtifact } from "#evals/chatImport/replyChains/report";
import { makeEvalProgress } from "#evals/progress";

const DEFAULT_ARTIFACT_DIRECTORY = "../../.claude/experiments/chat-import-reply-chains";

export class ReplyChainGateFailedError extends Schema.TaggedError<ReplyChainGateFailedError>()(
  "ReplyChainGateFailedError",
  { artifactPath: Schema.String, message: Schema.String },
) {}

export const resolveThresholds = (flags: ThresholdFlags, base: ReplyChainThresholds) => ({
  conversationMin: flags.conversationMin ?? base.conversationMin,
  smallTalkMax: flags.smallTalkMax ?? base.smallTalkMax,
  substanceMin: flags.substanceMin ?? base.substanceMin,
});

interface AskCaseOptions {
  readonly testCase: ReplyChainCase;
  readonly index: number;
  readonly seed: number;
  readonly model: string;
  readonly thresholds: ReplyChainThresholds;
  readonly limit: RateLimiter.RateLimiter;
}

const askCase = Effect.fn("evals.chatImport.replyChains.askCase")(function* ({
  testCase,
  index,
  seed,
  model,
  thresholds,
  limit,
}: AskCaseOptions) {
  const base = {
    id: testCase.id,
    category: testCase.category,
    promote: testCase.promote,
    hard: testCase.hard,
  };
  const failed = (failure: string): CaseResult => ({
    ...base,
    answers: null,
    failure,
    model: null,
    inputTokens: 0,
    latencyMs: 0,
  });
  const chain = Array.head(buildReplyChains(caseRows(testCase)));

  if (Option.isNone(chain)) return failed("NoChainBuilt");

  return yield* askJevAboutChain({
    state: replyChainState({
      channel: caseChannel(testCase),
      chain: chain.value,
      details: caseDetails(testCase, index, seed),
    }),
    model,
    thresholds,
    limit,
  }).pipe(
    Effect.match({
      onFailure: ({ reason }) => failed(reason),
      onSuccess: (verdict): CaseResult => ({
        ...base,
        answers: verdict.answers,
        failure: null,
        model: verdict.model,
        inputTokens: verdict.inputTokens,
        latencyMs: verdict.latencyMs,
      }),
    }),
  );
});

export const evaluateReplyChains = Effect.fn("evals.chatImport.replyChains.evaluate")(function* (
  flags: RunFlags,
) {
  const configuredModel = yield* replyChainJevModel;

  const model = flags.model ?? configuredModel;
  const thresholds = resolveThresholds(flags, REPLY_CHAIN_THRESHOLDS);
  const limit = yield* RateLimiter.make({
    limit: CHAT_IMPORT_GROUPING_JEV_REQUESTS_PER_SECOND,
    interval: "1 second",
    algorithm: "fixed-window",
  });
  const progress = yield* makeEvalProgress("reply chains", flags.runs * REPLY_CHAIN_CASES.length);
  const results = yield* Effect.forEach(Array.range(1, flags.runs), (run) =>
    Effect.forEach(
      REPLY_CHAIN_CASES,
      (testCase, index) =>
        askCase({ testCase, index, seed: flags.seed, model, thresholds, limit }).pipe(
          Effect.tap(() => progress.step(`run ${run} ${testCase.id}`)),
        ),
      { concurrency: CHAT_IMPORT_GROUPING_JEV_CONCURRENCY },
    ).pipe(Effect.map((cases) => ({ run, cases }))),
  );
  const createdAt = yield* DateTime.now;

  return {
    mode: "chat-import-reply-chains-run" as const,
    createdAt: DateTime.formatIso(createdAt),
    identity: {
      corpusVersion: REPLY_CHAIN_CORPUS_VERSION,
      questionsVersion: REPLY_CHAIN_QUESTIONS_VERSION,
      model,
      runs: flags.runs,
      seed: flags.seed,
      cases: REPLY_CHAIN_CASES.length,
      thresholds,
    },
    results,
  };
}, Effect.scoped);

export const runReplyChainEval = Effect.fn("evals.chatImport.replyChains.run")(function* (
  flags: RunFlags,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const startedAtMs = yield* Clock.currentTimeMillis;
  const artifact = yield* evaluateReplyChains(flags);
  const artifactPath =
    flags.out ?? path.join(DEFAULT_ARTIFACT_DIRECTORY, `online-${startedAtMs}.json`);
  const summary = summarizeArtifact(artifact, artifact.identity.thresholds);

  yield* fileSystem.makeDirectory(path.dirname(artifactPath), { recursive: true });
  yield* fileSystem.writeFileString(artifactPath, JSON.stringify(artifact, null, 2));
  yield* Console.log(`${renderSummary(artifact, summary)}\n\nartifact ${artifactPath}`);

  const failures = Array.getSomes([
    Option.liftPredicate(
      `${summary.pooled.failed} case answers failed`,
      () => summary.pooled.failed > 0,
    ),
    Option.liftPredicate("no Jev token usage was recorded", () => summary.usage.inputTokens === 0),
    Option.liftPredicate(
      `pooled precision ${summary.pooled.precision ?? "n/a"} is below ${PRECISION_FLOOR}`,
      () => (summary.pooled.precision ?? 0) < PRECISION_FLOOR,
    ),
  ]);

  if (Array.isNonEmptyReadonlyArray(failures)) {
    return yield* new ReplyChainGateFailedError({
      artifactPath,
      message: `The reply chain run failed ${failures.length} gates:\n${Array.join(failures, "\n")}`,
    });
  }

  return artifactPath;
});
