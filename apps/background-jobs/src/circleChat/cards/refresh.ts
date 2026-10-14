import type {
  CardDescribeResult,
  CardRefreshResult,
  CardStateResult,
  RunCardRefreshOptions,
} from "#circleChat/cards/types";
import { Effect, Option } from "effect";
import { runCardDescribe } from "#circleChat/cards/describe";
import { runCardState } from "#circleChat/cards/state";

type RefreshedState = Extract<CardStateResult, { _tag: "Refreshed" }>;

type DescribedCard = Extract<CardDescribeResult, { _tag: "Described" }>;

const asRefreshed = (state: CardStateResult) =>
  state._tag === "Refreshed" ? Option.some<RefreshedState>(state) : Option.none<RefreshedState>();

const asDescribed = (described: CardDescribeResult) =>
  described._tag === "Described"
    ? Option.some<DescribedCard>(described)
    : Option.none<DescribedCard>();

export const runCardRefresh = Effect.fn("circleChat.cards.refresh")(function* (
  options: RunCardRefreshOptions,
) {
  const state = yield* runCardState(options);

  if (state._tag === "Skipped" && state.reason !== "busy") {
    return { _tag: "Skipped", reason: state.reason } satisfies CardRefreshResult;
  }

  const refreshed = asRefreshed(state);
  const described = asDescribed(yield* runCardDescribe(options));
  const revision = Option.orElse(
    Option.map(described, (run) => run.revision),
    () => Option.map(refreshed, (run) => run.revision),
  );

  if (Option.isNone(revision)) {
    return { _tag: "Skipped", reason: "busy" } satisfies CardRefreshResult;
  }

  return {
    _tag: "Refreshed",
    revision: revision.value,
    applied:
      Option.exists(refreshed, ({ applied }) => applied) ||
      Option.exists(described, ({ applied }) => applied),
    phaseChanged: Option.exists(refreshed, ({ phaseChanged }) => phaseChanged),
    deferredAskAtMs: Option.flatMap(refreshed, ({ deferredAskAtMs }) => deferredAskAtMs),
    lineRetryAtMs: Option.flatMap(described, ({ lineRetryAtMs }) => lineRetryAtMs),
  } satisfies CardRefreshResult;
});
