import type { ChatImportGroupingConfig } from "#chatImport/grouping/config";
import type { GroupingRunArtifact, GroupingRunOptions } from "#evals/slack/grouping/types";
import { FileSystem, Path } from "@effect/platform";
import {
  DEFAULT_GROUPING_THRESHOLDS,
  GROUPING_PROMPT_VERSION,
} from "@reintersect/chat-import/grouping";
import { Array, Clock, Console, DateTime, Effect, Option } from "effect";
import { CHAT_IMPORT_GROUPING_CAPS, chatImportGroupingConfig } from "#chatImport/grouping/config";
import { makeEvalProgress } from "#evals/progress";
import {
  checkGroupingGates,
  gateFailures,
  SlackGroupingGateFailedError,
} from "#evals/slack/grouping/gates";
import {
  SLACK_GROUPING_JUDGE_MODEL,
  SLACK_GROUPING_JUDGE_PROMPT_VERSION,
  SLACK_GROUPING_JUDGE_REASONING,
} from "#evals/slack/grouping/judge";
import { OFFLINE_NAMING_MODEL } from "#evals/slack/grouping/offline";
import { summarizeGroupingRun } from "#evals/slack/grouping/summary";
import { renderGroupingRunTable } from "#evals/slack/grouping/table";
import { evaluateWorkspace, sweepBudgetFor } from "#evals/slack/grouping/workspace";
import { SLACK_GROUPING_CORPUS_VERSION } from "#evals/slack/workspace/generator";

const DEFAULT_ARTIFACT_DIRECTORY = "../../.claude/experiments/slack-grouping";

const resolveConfig = (base: ChatImportGroupingConfig, options: GroupingRunOptions) => {
  const namingModel = Option.getOrElse(options.namingModel, () => base.namingModel);
  const escalationModel = Option.getOrElse(options.escalationModel, () => base.escalationModel);

  return {
    namingModel,
    namingProviderOrder: Option.orElse(options.namingProviderOrder, () =>
      Option.filter(base.namingProviderOrder, () => namingModel === base.namingModel),
    ),
    namingReasoningEffort: Option.orElse(
      options.namingReasoningEffort,
      () => base.namingReasoningEffort,
    ),
    escalationModel,
    escalationProviderOrder: Option.orElse(options.escalationProviderOrder, () =>
      Option.filter(base.escalationProviderOrder, () => escalationModel === base.escalationModel),
    ),
    escalationReasoningEffort: Option.getOrElse(
      options.escalationReasoningEffort,
      () => base.escalationReasoningEffort,
    ),
    embeddingModel: Option.getOrElse(options.embeddingModel, () => base.embeddingModel),
    jevModel: base.jevModel,
    classifier: Option.getOrElse(options.escalation, () => base.classifier),
    allowProviderFallbacks: false,
  };
};

const liveOnly = <A>(stubbed: boolean, value: A) => (stubbed ? null : value);

const runIdentity = (
  { stubs, ...options }: GroupingRunOptions,
  config: ChatImportGroupingConfig,
) => ({
  promptVersion: GROUPING_PROMPT_VERSION,
  corpusVersion: SLACK_GROUPING_CORPUS_VERSION,
  offline: options.offline,
  stubs,
  reveal: options.reveal,
  sweepBudgets:
    options.reveal === "sample"
      ? Array.map(options.sizes, (size) => ({ size, ...sweepBudgetFor(options, size) }))
      : null,
  probe: options.probe,
  sizes: options.sizes,
  seeds: options.seeds,
  namingModel: stubs.naming ? OFFLINE_NAMING_MODEL : config.namingModel,
  namingProviderOrder: liveOnly(stubs.naming, Option.getOrNull(config.namingProviderOrder)),
  namingReasoningEffort: liveOnly(stubs.naming, Option.getOrNull(config.namingReasoningEffort)),
  classifier: stubs.escalation ? ("none" as const) : config.classifier,
  jevModel: stubs.escalation || config.classifier === "llm" ? null : config.jevModel,
  escalationModel: liveOnly(stubs.escalation, config.escalationModel),
  escalationProviderOrder: liveOnly(
    stubs.escalation,
    Option.getOrNull(config.escalationProviderOrder),
  ),
  escalationReasoningEffort: liveOnly(stubs.escalation, config.escalationReasoningEffort),
  allowProviderFallbacks: config.allowProviderFallbacks,
  embeddingModel: options.embeddings ? config.embeddingModel : null,
  judge: options.judge
    ? {
        model: SLACK_GROUPING_JUDGE_MODEL,
        reasoningEffort: SLACK_GROUPING_JUDGE_REASONING,
        promptVersion: SLACK_GROUPING_JUDGE_PROMPT_VERSION,
      }
    : null,
  thresholds: DEFAULT_GROUPING_THRESHOLDS,
  caps: CHAT_IMPORT_GROUPING_CAPS,
});

export const evaluateGroupingCorpus = Effect.fn("evals.slack.grouping.evaluate")(function* (
  options: GroupingRunOptions,
) {
  const base = yield* chatImportGroupingConfig;

  const config = resolveConfig(base, options);
  const plan = Array.flatMap(options.sizes, (size) =>
    Array.map(options.seeds, (seed) => ({ size, seed })),
  );
  const progress = yield* makeEvalProgress("slack grouping", plan.length);
  const createdAt = yield* DateTime.now;

  const evaluated = yield* Effect.forEach(plan, ({ size, seed }) =>
    evaluateWorkspace({ size, seed, options, config }).pipe(
      Effect.tap(() => progress.step(`${size} channels, seed ${seed}`)),
    ),
  );
  const workspaces = Array.map(evaluated, ({ report }) => report);
  const failures = Array.flatMap(evaluated, (workspace) => workspace.failures);
  const summary = summarizeGroupingRun({
    sizes: options.sizes,
    passes: options.probe ? ["initial", "probed"] : ["initial"],
    workspaces,
    failures,
  });

  return {
    mode: "slack-grouping-run",
    createdAt: DateTime.formatIso(createdAt),
    identity: runIdentity(options, config),
    summary,
    gates: checkGroupingGates({ reveal: options.reveal, summary }),
    workspaces,
    failures,
  } satisfies GroupingRunArtifact;
});

export const runGroupingEval = Effect.fn("evals.slack.grouping.run")(function* (
  options: GroupingRunOptions,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const startedAtMs = yield* Clock.currentTimeMillis;
  const artifact = yield* evaluateGroupingCorpus(options);
  const artifactPath = Option.getOrElse(options.out, () =>
    path.join(
      DEFAULT_ARTIFACT_DIRECTORY,
      `${options.offline ? "offline" : "online"}-${startedAtMs}.json`,
    ),
  );

  yield* fileSystem.makeDirectory(path.dirname(artifactPath), { recursive: true });
  yield* fileSystem.writeFileString(artifactPath, JSON.stringify(artifact, null, 2));
  yield* Console.log(renderGroupingRunTable({ artifact, artifactPath }));

  const failures = gateFailures(artifact.gates);

  if (Array.isNonEmptyReadonlyArray(failures)) {
    return yield* new SlackGroupingGateFailedError({
      artifactPath,
      failures,
      message: `The Slack grouping run failed ${failures.length} gates:\n${Array.join(failures, "\n")}`,
    });
  }

  return artifactPath;
});
