import type { OverlapFind } from "#circleChat/overlap/job";
import type { CircleRunSteerPayload } from "#circleChat/runSteer/window";
import type { QuietWindowActivity, QuietWindowTarget } from "#lib/jobs/quietWindow";
import type {
  AdvanceCardWindowsOptions,
  AdvanceCircleWindowOptions,
  AdvanceRunSteerOptions,
  AmbientWindowJob,
  CardRefresh,
  CirclePass,
  CirclePromisesJob,
  DelayedJob,
  EnqueueError,
  Recheck,
  RewindSmalltalkOptions,
} from "./types.ts";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Array, Clock, Duration, Effect, Layer, Option } from "effect";
import {
  AMBIENT_JOB,
  AMBIENT_JOB_OPTIONS,
  AMBIENT_WINDOW,
  ambientWindowKey,
} from "#circleChat/ambient/window";
import {
  FIND_CONVERSATION_OVERLAP_JOB,
  OVERLAP_FIND_DELAY,
  OVERLAP_FIND_JOB_OPTIONS,
  overlapFindKey,
} from "#circleChat/overlap/job";
import {
  RUN_STEER_JOB,
  RUN_STEER_JOB_OPTIONS,
  RUN_STEER_WINDOW,
  runSteerWindowKey,
} from "#circleChat/runSteer/window";
import { markSmalltalkRewind } from "#circleChat/smalltalk/cursor";
import {
  SMALLTALK_MEMORY_TIMING,
  smalltalkWindowJob,
  smalltalkWindowKey,
} from "#circleChat/smalltalk/window";
import {
  CIRCLE_CHAT_PROMISES_JOB,
  CIRCLE_CHAT_PROMISES_JOB_OPTIONS,
  CIRCLE_CHAT_PROMISES_WINDOW,
  circleChatPromisesWindowKey,
} from "#dmExtras/promises/lane";
import { MEMORY_POST_EXTRACTION_JOB_OPTIONS, memoryPostDeduplication } from "#exports/memorySync";
import { SEARCH_SYNC_JOB_OPTIONS, searchSyncDeduplication } from "#exports/searchSync";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { advanceQuietWindows, quietWindowJobKey } from "#lib/jobs/quietWindow";
import { bindPostLinksJob, bindPostResourcesJob } from "#memory/postBindingJobs";
import { StructuringScheduling } from "./scheduling.ts";
import {
  BATCH_JOB,
  BATCH_WINDOW,
  batchWindowKey,
  CARD_REFRESH_JOB,
  CARD_STATE_WINDOW,
  CARD_WINDOW,
  cardRefreshKey,
  cardStateWindowKey,
  cardWindowKey,
  circlePassKey,
  PLACE_JOB,
  PLACE_WINDOW,
  placeWindowKey,
  RECHECK_JOB,
  recheckKey,
  STRUCTURING_JOB_OPTIONS,
  stateRestartKey,
} from "./windows.ts";

const delayUntil = (deadlineAt: number, nowMs: number) => Math.max(0, deadlineAt - nowMs);

interface AdvanceCircleOptions extends AdvanceCircleWindowOptions {
  readonly window: QuietWindowTarget;
  readonly enqueue: (job: DelayedJob<CirclePass>) => Effect.Effect<void, EnqueueError>;
}

export const StructuringSchedulingLive = Layer.effect(
  StructuringScheduling,
  Effect.gen(function* () {
    const schedule = yield* BackgroundJobs;
    const redis = yield* RedisClientService;

    const advance = (activity: QuietWindowActivity, windows: ReadonlyArray<QuietWindowTarget>) =>
      advanceQuietWindows({ activity, windows }).pipe(
        Effect.provideService(RedisClientService, redis),
      );
    const place = ({ payload, delayMs }: DelayedJob<CirclePass>) =>
      schedule(PLACE_JOB, {
        payload,
        idempotencyKey: circlePassKey(payload),
        delay: delayMs,
        ...STRUCTURING_JOB_OPTIONS,
      }).pipe(Effect.asVoid);
    const batch = ({ payload, delayMs }: DelayedJob<CirclePass>) =>
      schedule(BATCH_JOB, {
        payload,
        idempotencyKey: circlePassKey(payload),
        delay: delayMs,
        ...STRUCTURING_JOB_OPTIONS,
      }).pipe(Effect.asVoid);
    const cardRefresh = ({ payload, delayMs }: DelayedJob<CardRefresh>) =>
      schedule(CARD_REFRESH_JOB, {
        payload,
        idempotencyKey: cardRefreshKey(payload),
        delay: delayMs,
        ...STRUCTURING_JOB_OPTIONS,
      }).pipe(Effect.asVoid);

    const advanceCircle = Effect.fn("circleChat.schedule.advanceCircle")(function* ({
      teamId,
      activity,
      restartKey,
      window,
      enqueue,
    }: AdvanceCircleOptions) {
      const nowMs = yield* Clock.currentTimeMillis;

      const windows = yield* advance(activity, [window]);

      yield* Effect.forEach(
        windows,
        ({ deadlineAt }) =>
          enqueue({
            payload: {
              teamId,
              deadlineAt,
              restartKey: Option.getOrNull(restartKey),
              more: 0,
              wait: 0,
            },
            delayMs: delayUntil(deadlineAt, nowMs),
          }),
        { discard: true },
      );
    });

    const promises = ({ payload, delayMs }: DelayedJob<CirclePromisesJob>) =>
      schedule(CIRCLE_CHAT_PROMISES_JOB, {
        payload,
        idempotencyKey: quietWindowJobKey({
          key: circleChatPromisesWindowKey(payload.teamId),
          deadlineAt: payload.deadlineAt,
        }),
        delay: delayMs,
        ...CIRCLE_CHAT_PROMISES_JOB_OPTIONS,
      }).pipe(Effect.asVoid);
    const ambient = ({ payload, delayMs }: DelayedJob<AmbientWindowJob>) =>
      schedule(AMBIENT_JOB, {
        payload,
        idempotencyKey: quietWindowJobKey({
          key: ambientWindowKey(payload.teamId),
          deadlineAt: payload.deadlineAt,
        }),
        delay: delayMs,
        ...AMBIENT_JOB_OPTIONS,
      }).pipe(Effect.asVoid);

    const runSteer = ({ payload, delayMs }: DelayedJob<CircleRunSteerPayload>) =>
      schedule(RUN_STEER_JOB, {
        payload,
        idempotencyKey: quietWindowJobKey({
          key: runSteerWindowKey(payload.runId),
          deadlineAt: payload.deadlineAt,
        }),
        delay: delayMs,
        ...RUN_STEER_JOB_OPTIONS,
      }).pipe(Effect.asVoid);

    const bindConversation = Effect.fn("circleChat.schedule.bindConversation")(function* (
      postId: string,
    ) {
      yield* schedule("bind-post-resources", bindPostResourcesJob(postId));
      yield* schedule("bind-post-links", bindPostLinksJob(postId));
    });

    const advanceSmalltalk = Effect.fn("circleChat.schedule.advanceSmalltalk")(function* ({
      teamId,
      activity,
    }: AdvanceCircleWindowOptions) {
      const nowMs = yield* Clock.currentTimeMillis;

      const windows = yield* advance(activity, [
        { key: smalltalkWindowKey(teamId), timing: SMALLTALK_MEMORY_TIMING },
      ]);

      yield* Effect.forEach(
        windows,
        (window) =>
          schedule(
            "extract-circle-chat-smalltalk-memory",
            smalltalkWindowJob({ teamId, window, nowMs }),
          ),
        { discard: true },
      );
    });

    return {
      advancePlace: (options: AdvanceCircleWindowOptions) =>
        advanceCircle({
          ...options,
          window: { key: placeWindowKey(options.teamId), timing: PLACE_WINDOW },
          enqueue: place,
        }),
      advanceBatch: (options: AdvanceCircleWindowOptions) =>
        advanceCircle({
          ...options,
          window: { key: batchWindowKey(options.teamId), timing: BATCH_WINDOW },
          enqueue: batch,
        }),
      advanceCards: Effect.fn("circleChat.schedule.advanceCards")(function* ({
        teamId,
        postIds,
        activity,
        restartKey,
      }: AdvanceCardWindowsOptions) {
        const nowMs = yield* Clock.currentTimeMillis;

        const posts = Array.dedupe(postIds);

        if (!Array.isNonEmptyReadonlyArray(posts)) return;

        const lanes = Array.flatMap(posts, (postId) => [
          {
            postId,
            restartKey: Option.getOrNull(restartKey),
            window: { key: cardWindowKey(postId), timing: CARD_WINDOW },
          },
          {
            postId,
            restartKey: stateRestartKey(restartKey),
            window: { key: cardStateWindowKey(postId), timing: CARD_STATE_WINDOW },
          },
        ]);
        const windows = yield* advance(
          activity,
          Array.map(lanes, ({ window }) => window),
        );

        yield* Effect.forEach(
          Array.zip(lanes, windows),
          ([lane, { deadlineAt }]) =>
            cardRefresh({
              payload: { teamId, postId: lane.postId, deadlineAt, restartKey: lane.restartKey },
              delayMs: delayUntil(deadlineAt, nowMs),
            }),
          { discard: true },
        );
      }),
      place,
      batch,
      recheck: ({ payload, delayMs }: DelayedJob<Recheck>) =>
        schedule(RECHECK_JOB, {
          payload,
          idempotencyKey: recheckKey(payload),
          delay: delayMs,
          ...STRUCTURING_JOB_OPTIONS,
        }).pipe(Effect.asVoid),
      cardRefresh,
      findOverlap: Effect.fn("circleChat.schedule.findOverlap")(function* (payload: OverlapFind) {
        const nowMs = yield* Clock.currentTimeMillis;

        yield* schedule(FIND_CONVERSATION_OVERLAP_JOB, {
          payload,
          idempotencyKey: overlapFindKey(payload.postId, nowMs),
          delay: Duration.toMillis(OVERLAP_FIND_DELAY),
          ...OVERLAP_FIND_JOB_OPTIONS,
        });
      }),
      syncMessages: (messageIds: ReadonlyArray<string>) =>
        Effect.forEach(
          Array.dedupe(messageIds),
          (commentId) =>
            schedule("sync-comment-to-meilisearch", {
              payload: { commentId },
              ...SEARCH_SYNC_JOB_OPTIONS,
              deduplication: searchSyncDeduplication(`comment:${commentId}`),
            }),
          { discard: true },
        ),
      syncPosts: (postIds: ReadonlyArray<string>) =>
        Effect.forEach(
          Array.dedupe(postIds),
          (postId) =>
            schedule("sync-post-to-meilisearch", {
              payload: { postId },
              ...SEARCH_SYNC_JOB_OPTIONS,
              deduplication: searchSyncDeduplication(`post:${postId}`),
            }),
          { discard: true },
        ),
      bindConversations: (postIds: ReadonlyArray<string>) =>
        Effect.forEach(Array.dedupe(postIds), bindConversation, { discard: true }),
      extractConversations: (postIds: ReadonlyArray<string>) =>
        Effect.forEach(
          Array.dedupe(postIds),
          (postId) =>
            schedule("extract-post-memories", {
              payload: { postId },
              ...MEMORY_POST_EXTRACTION_JOB_OPTIONS,
              deduplication: memoryPostDeduplication(postId),
            }),
          { discard: true },
        ),
      advanceSmalltalk,
      rewindSmalltalk: Effect.fn("circleChat.schedule.rewindSmalltalk")(function* ({
        entryId,
        ...options
      }: RewindSmalltalkOptions) {
        yield* markSmalltalkRewind({ teamId: options.teamId, entryId }).pipe(
          Effect.provideService(RedisClientService, redis),
        );
        yield* advanceSmalltalk(options);
      }),
      advancePromises: Effect.fn("circleChat.schedule.advancePromises")(function* ({
        teamId,
        activity,
      }: Omit<AdvanceCircleWindowOptions, "restartKey">) {
        const nowMs = yield* Clock.currentTimeMillis;

        const windows = yield* advance(activity, [
          { key: circleChatPromisesWindowKey(teamId), timing: CIRCLE_CHAT_PROMISES_WINDOW },
        ]);

        yield* Effect.forEach(
          windows,
          ({ deadlineAt }) =>
            promises({ payload: { teamId, deadlineAt }, delayMs: delayUntil(deadlineAt, nowMs) }),
          { discard: true },
        );
      }),
      promises,
      advanceAmbient: Effect.fn("circleChat.schedule.advanceAmbient")(function* ({
        teamId,
        activity,
      }: Omit<AdvanceCircleWindowOptions, "restartKey">) {
        const nowMs = yield* Clock.currentTimeMillis;

        const windows = yield* advance(activity, [
          { key: ambientWindowKey(teamId), timing: AMBIENT_WINDOW },
        ]);

        yield* Effect.forEach(
          windows,
          ({ deadlineAt }) =>
            ambient({ payload: { teamId, deadlineAt }, delayMs: delayUntil(deadlineAt, nowMs) }),
          { discard: true },
        );
      }),
      ambient,
      advanceRunSteer: Effect.fn("circleChat.schedule.advanceRunSteer")(function* ({
        runId,
        activity,
      }: AdvanceRunSteerOptions) {
        const nowMs = yield* Clock.currentTimeMillis;

        const windows = yield* advance(activity, [
          { key: runSteerWindowKey(runId), timing: RUN_STEER_WINDOW },
        ]);

        yield* Effect.forEach(
          windows,
          ({ deadlineAt }) =>
            runSteer({ payload: { runId, deadlineAt }, delayMs: delayUntil(deadlineAt, nowMs) }),
          { discard: true },
        );
      }),
      runSteer,
    };
  }),
);
