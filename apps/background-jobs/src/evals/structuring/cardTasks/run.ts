import type { CardTaskRunOptions } from "#evals/structuring/types";
import { Effect, Match } from "effect";
import {
  relayFrontierCalls,
  runRelayFrontier,
  runRelayRules,
} from "#evals/structuring/cards/relayRun";
import { runCardsRules } from "#evals/structuring/cards/run";
import { cardsFrontierCalls, runCardsFrontier } from "#evals/structuring/frontier/cards";
import { gatePaidRun } from "#evals/structuring/frontier/estimate";
import { runSettledFrontier, settledFrontierCalls } from "#evals/structuring/frontier/settled";
import { runStatusFrontier, statusFrontierCalls } from "#evals/structuring/frontier/status";
import { runSettledRules } from "#evals/structuring/settled/run";
import { runStatusRules } from "#evals/structuring/status/run";

export const runCardTaskRules = (options: CardTaskRunOptions) =>
  Match.value(options.task).pipe(
    Match.when("status", () => runStatusRules(options)),
    Match.when("settled", () => runSettledRules(options)),
    Match.when("cards", () => runCardsRules(options)),
    Match.when("relay", () => runRelayRules(options)),
    Match.exhaustive,
    Effect.asVoid,
  );

export const runCardTaskFrontier = (options: CardTaskRunOptions) =>
  Match.value(options.task).pipe(
    Match.when("status", () => runStatusFrontier(options)),
    Match.when("settled", () => runSettledFrontier(options)),
    Match.when("cards", () => runCardsFrontier(options)),
    Match.when("relay", () => runRelayFrontier(options)),
    Match.exhaustive,
    Effect.asVoid,
  );

export const estimateCardTaskFrontier = (options: CardTaskRunOptions) =>
  Match.value(options.task).pipe(
    Match.when("status", () => statusFrontierCalls),
    Match.when("settled", () => settledFrontierCalls),
    Match.when("cards", () => cardsFrontierCalls),
    Match.when("relay", () => relayFrontierCalls),
    Match.exhaustive,
    Effect.flatMap((calls) => gatePaidRun({ calls, allowPaid: false })),
  );
