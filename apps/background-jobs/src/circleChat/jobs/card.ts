import type { CardRefreshResult, CardStateResult } from "#circleChat/cards/types";
import type { CardRefresh } from "./types.ts";
import { createUlid } from "@reintersect/database/ulid";
import { Clock, Duration, Effect, Option } from "effect";
import { runLineRetry } from "#circleChat/cards/lineRetry";
import { runCardRefresh } from "#circleChat/cards/refresh";
import { runCardState } from "#circleChat/cards/state";
import { releaseWindow, untilDeadline, whenWindowDue } from "./pass.ts";
import { StructuringScheduling } from "./scheduling.ts";
import {
  CARD_REFRESH_JOB,
  CARD_STATE_WINDOW,
  CARD_WINDOW,
  cardRefreshKey,
  cardStateWindowKey,
  cardWindowKey,
  isStateRestart,
  jobRequestKey,
  lineRetryKey,
  lineRetryRevision,
  SETTLED_WAKE_KEY,
  SETTLED_WAKE_MARGIN,
} from "./windows.ts";

export const cardRequestKey = (payload: CardRefresh) =>
  jobRequestKey(CARD_REFRESH_JOB, cardRefreshKey(payload));

const isSettledWake = ({ restartKey }: CardRefresh) => restartKey === SETTLED_WAKE_KEY;

const isWake = (payload: CardRefresh) =>
  isSettledWake(payload) || Option.isSome(lineRetryRevision(payload.restartKey));

const deferredAskAtMs = (result: CardRefreshResult | CardStateResult) =>
  result._tag === "Refreshed" ? result.deferredAskAtMs : Option.none();

const lineRetry = (result: CardRefreshResult) =>
  result._tag === "Refreshed"
    ? Option.map(result.lineRetryAtMs, (atMs) => ({ atMs, revision: result.revision }))
    : Option.none();

export const runCardRefreshJob = Effect.fn("circleChat.jobs.cardRefresh")(function* (
  payload: CardRefresh,
) {
  const scheduling = yield* StructuringScheduling;

  const { teamId, postId } = payload;
  const refreshAt = (deadlineAt: number, restartKey: string | null) =>
    Effect.flatMap(untilDeadline(deadlineAt), (delayMs) =>
      scheduling.cardRefresh({ payload: { teamId, postId, deadlineAt, restartKey }, delayMs }),
    );

  const retryRevision = lineRetryRevision(payload.restartKey);

  if (Option.isSome(retryRevision)) {
    return yield* runLineRetry({
      teamId,
      postId,
      revision: retryRevision.value,
      requestKey: cardRequestKey(payload),
    }).pipe(
      Effect.tap((rewritten) => scheduling.syncPosts([postId]).pipe(Effect.when(() => rewritten))),
      Effect.asVoid,
    );
  }

  if (isSettledWake(payload)) {
    const nowMs = yield* Clock.currentTimeMillis;

    return yield* scheduling.advanceCards({
      teamId,
      postIds: [postId],
      activity: { id: createUlid(nowMs), occurredAt: nowMs },
      restartKey: Option.none(),
    });
  }

  const scheduleSettledWake = (result: CardRefreshResult | CardStateResult) =>
    Effect.transposeMapOption(deferredAskAtMs(result), (wakeAt) =>
      refreshAt(wakeAt + Duration.toMillis(SETTLED_WAKE_MARGIN), SETTLED_WAKE_KEY),
    );

  if (isStateRestart(payload.restartKey)) {
    return yield* whenWindowDue({
      key: cardStateWindowKey(postId),
      timing: CARD_STATE_WINDOW,
      deadlineAt: payload.deadlineAt,
      digest: runCardState({ teamId, postId, requestKey: cardRequestKey(payload) }).pipe(
        Effect.tap(scheduleSettledWake),
        Effect.as(true),
      ),
      reschedule: ({ deadlineAt }) => refreshAt(deadlineAt, payload.restartKey),
    });
  }

  yield* whenWindowDue({
    key: cardWindowKey(postId),
    timing: CARD_WINDOW,
    deadlineAt: payload.deadlineAt,
    digest: runCardRefresh({ teamId, postId, requestKey: cardRequestKey(payload) }).pipe(
      Effect.tap((result) =>
        scheduling.syncPosts([postId]).pipe(Effect.when(() => result._tag === "Refreshed")),
      ),
      Effect.tap((result) =>
        scheduling
          .findOverlap({ teamId, postId })
          .pipe(Effect.when(() => result._tag === "Refreshed")),
      ),
      Effect.tap(scheduleSettledWake),
      Effect.tap((result) =>
        Effect.transposeMapOption(lineRetry(result), ({ atMs, revision }) =>
          refreshAt(atMs, lineRetryKey(revision)),
        ),
      ),
      Effect.as(true),
    ),
    reschedule: ({ deadlineAt }) => refreshAt(deadlineAt, null),
  });
});

export const releaseCardWindow = (payload: CardRefresh) =>
  releaseWindow({
    key: isStateRestart(payload.restartKey)
      ? cardStateWindowKey(payload.postId)
      : cardWindowKey(payload.postId),
    deadlineAt: payload.deadlineAt,
  }).pipe(
    Effect.unless(() => isWake(payload)),
    Effect.asVoid,
  );
