import type { NormalizedProposal } from "@reintersect/chat-import/proposal";
import type { ChatImportGroupingConfig } from "#chatImport/grouping/config";
import type {
  GroupingFailure,
  GroupingJudgeReport,
  GroupingPass,
  GroupingRunOptions,
} from "#evals/slack/grouping/types";
import type { GeneratedWorkspace, WorkspaceChannelCount } from "#evals/slack/workspace/types";
import { Array, Effect, Either, Option, pipe } from "effect";
import { decisionChanges } from "#evals/slack/grouping/changes";
import { judgeCircleNames } from "#evals/slack/grouping/judge";
import { runGroupingPass } from "#evals/slack/grouping/pass";
import { scaledSweepBudget } from "#evals/slack/workspace/evidence";
import { generateWorkspace } from "#evals/slack/workspace/generator";
import { scoreGrouping } from "#evals/slack/workspace/groupingScore";
import { revealProbe } from "#evals/slack/workspace/reveal";

type PassOutcome = Effect.Effect.Success<ReturnType<typeof runGroupingPass>>;

type PassError = Effect.Effect.Error<ReturnType<typeof runGroupingPass>>;

interface PassAttempt {
  readonly pass: GroupingPass;
  readonly workspace: GeneratedWorkspace;
  readonly outcome: Either.Either<PassOutcome, PassError>;
  readonly before: Option.Option<NormalizedProposal>;
}

interface PassReportOptions {
  readonly attempt: PassAttempt;
  readonly outcome: PassOutcome;
  readonly judge: Option.Option<GroupingJudgeReport>;
}

const passReport = ({ attempt, outcome, judge }: PassReportOptions) => ({
  pass: attempt.pass,
  score: scoreGrouping({ workspace: attempt.workspace, result: outcome.result }),
  stats: outcome.result.stats,
  probeChannels: outcome.result.probeChannelIds.length,
  timingsMs: outcome.timingsMs,
  costUsd: outcome.costUsd,
  models: outcome.models,
  mapReused: outcome.mapReused,
  changes: Option.getOrNull(
    Option.map(attempt.before, (before) => decisionChanges(before, outcome.result)),
  ),
  judge: Option.getOrNull(judge),
});

export const sweepBudgetFor = (
  { sweepPages, probeBudget }: Pick<GroupingRunOptions, "sweepPages" | "probeBudget">,
  size: WorkspaceChannelCount,
) => {
  const scaled = scaledSweepBudget(size);

  return {
    sweepPages: Option.getOrElse(sweepPages, () => scaled.sweepPages),
    probeBudget: Option.getOrElse(probeBudget, () => scaled.probeBudget),
  };
};

export interface EvaluateWorkspaceOptions {
  readonly size: WorkspaceChannelCount;
  readonly seed: number;
  readonly options: GroupingRunOptions;
  readonly config: ChatImportGroupingConfig;
}

export const evaluateWorkspace = Effect.fn("evals.slack.grouping.workspace")(function* ({
  size,
  seed,
  options,
  config,
}: EvaluateWorkspaceOptions) {
  const workspace = generateWorkspace({
    seed,
    channelCount: size,
    reveal: { mode: options.reveal, ...sweepBudgetFor(options, size) },
  });
  const runPass = (passWorkspace: GeneratedWorkspace, previous: Option.Option<PassOutcome>) =>
    Effect.either(
      runGroupingPass({
        importId: `eval-slack-grouping-${size}-${seed}`,
        workspace: passWorkspace,
        previous: Option.map(previous, ({ draft }) => draft),
        config,
        embeddings: options.embeddings,
        stubs: options.stubs,
      }),
    );

  const initial = yield* runPass(workspace, Option.none());
  const probed = yield* pipe(
    Either.getRight(initial),
    Option.filter(() => options.probe),
    Option.map((first) => {
      const revealed = revealProbe(workspace, first.result.probeChannelIds);

      return Effect.map(
        runPass(revealed, Option.some(first)),
        (outcome): PassAttempt => ({
          pass: "probed",
          workspace: revealed,
          outcome,
          before: Option.some(first.result),
        }),
      );
    }),
    Effect.transposeOption,
  );
  const attempts: ReadonlyArray<PassAttempt> = [
    { pass: "initial", workspace, outcome: initial, before: Option.none() },
    ...Option.toArray(probed),
  ];
  const [failures, succeeded] = Array.partitionMap(attempts, (attempt) =>
    Either.match(attempt.outcome, {
      onLeft: (error): Either.Either<never, GroupingFailure> =>
        Either.left({ size, seed, pass: attempt.pass, error: String(error) }),
      onRight: (outcome) => Either.right({ attempt, outcome }),
    }),
  );
  const passes = yield* Effect.forEach(succeeded, ({ attempt, outcome }) =>
    Effect.when(
      judgeCircleNames({ workspace: attempt.workspace, groups: outcome.result.groups }),
      () => options.judge,
    ).pipe(Effect.map((judge) => passReport({ attempt, outcome, judge }))),
  );

  return {
    report: {
      size,
      seed,
      workspaceName: workspace.workspaceName,
      channels: workspace.input.channels.length,
      sweep: workspace.sweep,
      passes,
    },
    failures,
  };
});
