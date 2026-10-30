import type { BackfillPassResult } from "#chatImport/structure/pass";
import type { StructureCircle, StructureState, StructureWake } from "#chatImport/structure/state";
import type { LaneResult, LaneRun, StepProgress } from "#chatImport/structure/types";
import { Array, Cause, Effect, Either, Exit, Match, Option } from "effect";
import { indexImportedConversations } from "#chatImport/chat/search";
import { settleImportedCard } from "#chatImport/structure/cards";
import { STRUCTURE_CARDS_PER_STEP } from "#chatImport/structure/constants";
import { laneResult } from "#chatImport/structure/merge";
import { runBackfillPass } from "#chatImport/structure/pass";
import { cardBatch, wakeBatch, weekWindow, withoutWakes } from "#chatImport/structure/state";
import { openCircle } from "#circleChat/place/circle";

export const unchanged = (state: StructureState, delayMs = 0): StepProgress => ({
  state,
  costUsd: 0,
  messages: 0,
  conversations: 0,
  delayMs,
});

const totalCost = (settled: ReadonlyArray<{ readonly costUsd: number }>) =>
  Array.reduce(settled, 0, (total, { costUsd }) => total + costUsd);

const afterPass = (circle: StructureCircle, result: BackfillPassResult) =>
  Match.value(result).pipe(
    Match.tags({
      Busy: () => laneResult(circle, [{ _tag: "Deferred" }]),
      LivePending: () => laneResult(circle, [{ _tag: "Deferred" }]),
      Closed: () => laneResult(circle, [{ _tag: "Closed" }]),
      Empty: () => laneResult(circle, [{ _tag: "WeekDone" }]),
      Placed: ({ attempted, costUsd, conversationsCreated, touchedPostIds }): LaneResult => ({
        circle,
        outcomes: [{ _tag: "Placed", touchedPostIds }],
        costUsd,
        messages: attempted,
        conversations: conversationsCreated,
      }),
    }),
    Match.exhaustive,
  );

export interface RunLaneStepOptions {
  readonly state: StructureState;
  readonly circle: StructureCircle;
  readonly requestKey: string;
}

export interface RunPlaceOptions extends RunLaneStepOptions {
  readonly importId: string;
}

export const runPlace = Effect.fn("chatImport.structure.place")(function* ({
  importId,
  state,
  circle,
  requestKey,
}: RunPlaceOptions) {
  const result = yield* runBackfillPass({
    importId,
    teamId: circle.teamId,
    requestKey,
    ...weekWindow({ anchorAtMs: state.anchorAtMs, week: circle.week }),
  });
  const touched = result._tag === "Placed" ? result.touchedPostIds : [];
  const opened = yield* openCircle(circle.teamId);

  yield* Either.match(opened, {
    onLeft: () => Effect.void,
    onRight: (scope) =>
      Effect.forEach(
        touched,
        (postId) =>
          settleImportedCard({
            circle: scope,
            postId,
            requestKey: `${requestKey}:settle:${postId}`,
            refresh: false,
          }),
        { discard: true },
      ),
  });

  return afterPass(circle, result);
});

export const runCards = Effect.fn("chatImport.structure.cards")(function* ({
  state,
  circle,
  requestKey,
}: RunLaneStepOptions) {
  const opened = yield* openCircle(circle.teamId);

  if (Either.isLeft(opened)) {
    return {
      result: laneResult(circle, [{ _tag: "Closed" }]),
      failure: Option.none(),
    } satisfies LaneRun;
  }

  const batch = cardBatch(state, circle.teamId);
  const exits = yield* Effect.forEach(
    batch,
    (card) =>
      settleImportedCard({
        circle: opened.right,
        postId: card.postId,
        requestKey: `${requestKey}:card:${card.postId}`,
        refresh: true,
      }).pipe(
        Effect.map((result) => ({ ...card, ...result })),
        Effect.exit,
      ),
    { concurrency: STRUCTURE_CARDS_PER_STEP },
  );
  const [stopped, settled] = Array.partitionMap(Array.zip(batch, exits), ([card, exit]) =>
    Exit.match(exit, {
      onFailure: (cause) => Either.left({ card, cause }),
      onSuccess: (value) => Either.right(value),
    }),
  );
  const failed = Array.filter(stopped, ({ cause }) => !Cause.isInterruptedOnly(cause));

  yield* indexImportedConversations(Array.map(settled, ({ postId }) => postId));

  return {
    result: {
      circle,
      outcomes:
        Array.isNonEmptyReadonlyArray(settled) || !Array.isNonEmptyReadonlyArray(failed)
          ? [{ _tag: "Refreshed", done: settled, settled }]
          : [],
      costUsd: totalCost(settled),
      messages: 0,
      conversations: 0,
    },
    failure: Array.match(failed, {
      onEmpty: () => Option.none(),
      onNonEmpty: ([first, ...rest]) =>
        Option.some({
          cause: Array.reduce(rest, first.cause, (all, { cause }) => Cause.parallel(all, cause)),
          cards: Array.map(failed, ({ card }) => card),
        }),
    }),
  } satisfies LaneRun;
});

interface SettleWakeOptions {
  readonly wake: StructureWake;
  readonly requestKey: string;
}

const settleWake = Effect.fn("chatImport.structure.settleWake")(function* ({
  wake,
  requestKey,
}: SettleWakeOptions) {
  const opened = yield* openCircle(wake.teamId);

  return yield* Either.match(opened, {
    onLeft: () => Effect.succeed({ costUsd: 0 }),
    onRight: (circle) =>
      settleImportedCard({
        circle,
        postId: wake.postId,
        requestKey: `${requestKey}:wake:${wake.postId}`,
        refresh: true,
      }),
  });
});

export interface RunWakesOptions {
  readonly state: StructureState;
  readonly requestKey: string;
  readonly nowMs: number;
}

export const runWakes = Effect.fn("chatImport.structure.wakes")(function* ({
  state,
  requestKey,
  nowMs,
}: RunWakesOptions) {
  const batch = wakeBatch(state);
  const due = Array.filter(batch, ({ atMs }) => atMs <= nowMs);

  if (!Array.isNonEmptyReadonlyArray(due)) {
    return unchanged(
      state,
      Array.match(batch, {
        onEmpty: () => 0,
        onNonEmpty: ([first]) => Math.max(0, first.atMs - nowMs),
      }),
    );
  }

  const settled = yield* Effect.forEach(due, (wake) => settleWake({ wake, requestKey }), {
    concurrency: STRUCTURE_CARDS_PER_STEP,
  });

  yield* indexImportedConversations(Array.map(due, ({ postId }) => postId));

  return {
    state: withoutWakes(state, due),
    costUsd: totalCost(settled),
    messages: 0,
    conversations: 0,
    delayMs: 0,
  } satisfies StepProgress;
});
