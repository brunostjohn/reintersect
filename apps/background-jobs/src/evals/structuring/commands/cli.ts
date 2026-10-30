import type { StructuringCommand } from "#evals/structuring/types";
import { BunCommandExecutor } from "@effect/platform-bun";
import { TypeSafe } from "@reintersect/effect/services";
import { Effect, Either, Match, Option } from "effect";
import { CardTaskModel } from "#circleChat/cards/model";
import {
  isStructuringCommand,
  parseStructuringCommand,
  STRUCTURING_EVAL_USAGE,
} from "#evals/structuring/args";
import { runClosedLoopTune } from "#evals/structuring/assign/closedLoopRun";
import {
  estimateAssign,
  isPaidAssign,
  runOfflineAssign,
  runPaidAssign,
} from "#evals/structuring/assign/commands";
import { runTuneScorer } from "#evals/structuring/assign/tune";
import { backfillWithModel, isModelBackfill } from "#evals/structuring/backfill/commands";
import { compareBackfill } from "#evals/structuring/backfill/compare";
import { estimateBackfill } from "#evals/structuring/backfill/run";
import {
  estimateCardTaskFrontier,
  runCardTaskFrontier,
  runCardTaskRules,
} from "#evals/structuring/cardTasks/run";
import { IRC_CACHE_DIRECTORY } from "#evals/structuring/irc/cache";
import { importIrc } from "#evals/structuring/irc/import";
import {
  laneDryRun,
  laneEstimate,
  lanePaidRun,
  laneRescore,
} from "#evals/structuring/lanes/commands";
import { estimateCheckReplay, runCheckReplay } from "#evals/structuring/promise/checkReplay";
import { runPromiseDryRun } from "#evals/structuring/promise/dryRun";
import { estimatePromiseReplay, runPromiseReplay } from "#evals/structuring/promise/replay";
import { rescorePromiseRun } from "#evals/structuring/promise/rescore";
import { estimatePromiseRun, runPromisePaid } from "#evals/structuring/promise/run";
import { estimateReplay, runReplay } from "#evals/structuring/replay/run";
import { rescoreSettledRun } from "#evals/structuring/settled/rescoreRun";
import { runShadowReport, ShadowReportDatabaseLive } from "#evals/structuring/shadowReport";
import { rescoreStatusRun } from "#evals/structuring/status/rescore";
import { runStructuringValidate } from "#evals/structuring/validate";

export { STRUCTURING_EVAL_USAGE };

type CardTaskCommand = Extract<StructuringCommand, { readonly _tag: "cardTaskRun" }>;

type AssignRunCommand = Extract<StructuringCommand, { readonly _tag: "assignRun" }>;

type AssignBackfillCommand = Extract<StructuringCommand, { readonly _tag: "assignBackfill" }>;

type PromiseRunCommand = Extract<StructuringCommand, { readonly _tag: "promiseRun" }>;

type ReplayRunCommand = Extract<StructuringCommand, { readonly _tag: "cardReplay" }>;

type PromiseReplayCommand = Extract<StructuringCommand, { readonly _tag: "promiseReplay" }>;

type CheckReplayCommand = Extract<StructuringCommand, { readonly _tag: "promiseCheckReplay" }>;

type LaneRunCommand = Extract<StructuringCommand, { readonly _tag: "laneRun" }>;

type PaidCommand =
  | CardTaskCommand
  | AssignRunCommand
  | AssignBackfillCommand
  | PromiseRunCommand
  | ReplayRunCommand
  | PromiseReplayCommand
  | CheckReplayCommand
  | LaneRunCommand;

const isPaidRun = (parsed: StructuringCommand): parsed is PaidCommand => {
  if (parsed._tag === "cardTaskRun") {
    return parsed.options.pipeline === "frontier" && parsed.options.allowPaid;
  }
  if (
    parsed._tag === "promiseRun" ||
    parsed._tag === "cardReplay" ||
    parsed._tag === "promiseReplay" ||
    parsed._tag === "promiseCheckReplay" ||
    parsed._tag === "laneRun"
  ) {
    return parsed.options.allowPaid;
  }
  if (parsed._tag === "assignBackfill") return isModelBackfill(parsed.options);

  return parsed._tag === "assignRun" && isPaidAssign(parsed.options) && parsed.options.allowPaid;
};

const paidRun = (command: string, paths: readonly string[]) =>
  Option.filter(Either.getRight(parseStructuringCommand(command, paths)), isPaidRun);

const withModel = (parsed: PaidCommand) => {
  if (parsed._tag === "promiseRun") {
    return runPromisePaid(parsed.options).pipe(Effect.provide(TypeSafe.Default));
  }
  if (parsed._tag === "promiseReplay") return runPromiseReplay(parsed.options);
  if (parsed._tag === "promiseCheckReplay") return runCheckReplay(parsed.options);
  if (parsed._tag === "cardReplay") {
    return runReplay(parsed.options).pipe(Effect.provide(CardTaskModel.Default));
  }
  if (parsed._tag === "laneRun") return lanePaidRun(parsed.suite, parsed.options);
  if (parsed._tag === "assignBackfill") {
    return backfillWithModel(parsed.options).pipe(Effect.provide(BunCommandExecutor.layer));
  }

  return parsed._tag === "cardTaskRun"
    ? runCardTaskFrontier(parsed.options)
    : runPaidAssign(parsed.options).pipe(Effect.provide(BunCommandExecutor.layer));
};

export const structuringCommandWithModel = (command: string, paths: readonly string[]) =>
  isStructuringCommand(command) ? Option.map(paidRun(command, paths), withModel) : Option.none();

export const structuringCommandWithoutModel = (command: string, paths: readonly string[]) => {
  if (!isStructuringCommand(command) || Option.isSome(paidRun(command, paths))) {
    return Option.none();
  }

  return Option.some(
    Either.match(parseStructuringCommand(command, paths), {
      onLeft: (error) => Effect.fail(error),
      onRight: (parsed) =>
        Match.value(parsed).pipe(
          Match.tagsExhaustive({
            validate: () => runStructuringValidate,
            assignRun: ({ options }) =>
              isPaidAssign(options)
                ? estimateAssign(options)
                : runOfflineAssign(options).pipe(Effect.provide(BunCommandExecutor.layer)),
            assignBackfill: ({ options }) => estimateBackfill(options),
            assignCompare: ({ options }) => compareBackfill(options),
            tuneScorer: ({ options }) =>
              options.closedLoop ? runClosedLoopTune(options) : runTuneScorer(options),
            ircImport: ({ options }) =>
              importIrc({ cacheDirectory: IRC_CACHE_DIRECTORY, ...options }),
            cardTaskRun: ({ options }) =>
              options.pipeline === "frontier"
                ? estimateCardTaskFrontier(options)
                : runCardTaskRules(options),
            cardTaskRescore: ({ options }) =>
              options.task === "settled" ? rescoreSettledRun(options) : rescoreStatusRun(options),
            shadowReport: ({ options }) =>
              runShadowReport(options).pipe(Effect.provide(ShadowReportDatabaseLive)),
            promiseDryRun: () => runPromiseDryRun,
            promiseRun: ({ options }) => estimatePromiseRun(options),
            promiseRescore: ({ options }) => rescorePromiseRun(options),
            promiseReplay: ({ options }) => estimatePromiseReplay(options),
            promiseCheckReplay: ({ options }) => estimateCheckReplay(options),
            cardReplay: ({ options }) => estimateReplay(options),
            laneDryRun: ({ suite }) => laneDryRun(suite),
            laneRun: ({ suite }) => laneEstimate(suite),
            laneRescore: ({ suite, options }) => laneRescore(suite, options),
          }),
        ),
    }),
  );
};
