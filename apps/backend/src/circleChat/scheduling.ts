import type { CircleChatRunSteerRequest, CircleChatStructuringRequest } from "#circleChat/types";
import { StructuringScheduling } from "@reintersect/background-jobs";
import { createUlid } from "@reintersect/database/ulid";
import { Array, Clock, Context, Effect, Layer, Option } from "effect";

export class CircleChatStructuringScheduler extends Context.Tag(
  "@reintersect/backend/CircleChatStructuringScheduler",
)<
  CircleChatStructuringScheduler,
  {
    readonly schedule: (request: CircleChatStructuringRequest) => Effect.Effect<void>;
    readonly steerRun: (request: CircleChatRunSteerRequest) => Effect.Effect<void>;
  }
>() {}

const logScheduleFailure = (teamId: string, cause: unknown) =>
  Effect.logWarning("Couldn't advance a circle chat structuring window; the sweep restarts it", {
    teamId,
    cause,
  });

const logAmbientFailure = (teamId: string, cause: unknown) =>
  Effect.logWarning("Couldn't advance the circle agent's ambient window", { teamId, cause });

const logRunSteerFailure = (runId: string, cause: unknown) =>
  Effect.logWarning("Couldn't advance a run's steering window", { runId, cause });

export const CircleChatStructuringSchedulerLive = Layer.effect(
  CircleChatStructuringScheduler,
  Effect.map(StructuringScheduling, (scheduling) => ({
    schedule: Effect.fn("circleChat.structuring.advanceWindows")(
      function* ({
        teamId,
        unfiledMessageIds,
        filedMessageIds = [],
        conversationIds,
        activity,
        recheck,
        smalltalkRewindEntryId,
      }: CircleChatStructuringRequest) {
        const nowMs = yield* Clock.currentTimeMillis;

        const windows = {
          teamId,
          activity: Option.getOrElse(Option.fromNullable(activity), () => ({
            id: createUlid(nowMs),
            occurredAt: nowMs,
          })),
          restartKey: Option.none<string>(),
        };

        yield* Effect.all(
          [
            scheduling.advancePlace(windows),
            scheduling.advanceBatch(windows),
            scheduling.advanceSmalltalk(windows),
          ],
          { discard: true },
        ).pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(unfiledMessageIds)));
        yield* Effect.transposeMapOption(
          Option.fromNullable(recheck),
          ({ placeRequestKey, messageIds }) =>
            scheduling.recheck({
              payload: { teamId, placeRequestKey, messageIds, wait: 0 },
              delayMs: 0,
            }),
        );
        yield* Effect.transposeMapOption(Option.fromNullable(smalltalkRewindEntryId), (entryId) =>
          scheduling.rewindSmalltalk({ ...windows, entryId }),
        );
        yield* scheduling.advanceCards({ ...windows, postIds: conversationIds });
        yield* scheduling
          .advancePromises(windows)
          .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(filedMessageIds)));
        yield* scheduling.advanceAmbient(windows).pipe(
          Effect.when(() =>
            Array.isNonEmptyReadonlyArray(Array.appendAll(unfiledMessageIds, filedMessageIds)),
          ),
          Effect.catchTags({
            RedisError: (cause) => logAmbientFailure(teamId, cause),
            AddJobError: (cause) => logAmbientFailure(teamId, cause),
            GetQueueError: (cause) => logAmbientFailure(teamId, cause),
          }),
        );
      },
      (effect, { teamId }) =>
        effect.pipe(
          Effect.catchTags({
            RedisError: (cause) => logScheduleFailure(teamId, cause),
            AddJobError: (cause) => logScheduleFailure(teamId, cause),
            GetQueueError: (cause) => logScheduleFailure(teamId, cause),
          }),
        ),
    ),
    steerRun: Effect.fn("circleChat.structuring.steerRun")(
      function* (request: CircleChatRunSteerRequest) {
        yield* scheduling.advanceRunSteer(request);
      },
      (effect, { runId }) =>
        effect.pipe(
          Effect.catchTags({
            RedisError: (cause) => logRunSteerFailure(runId, cause),
            AddJobError: (cause) => logRunSteerFailure(runId, cause),
            GetQueueError: (cause) => logRunSteerFailure(runId, cause),
          }),
        ),
    ),
  })),
);

export const scheduleCircleChatStructuring = Effect.fn("circleChat.scheduleStructuring")(function* (
  request: CircleChatStructuringRequest,
) {
  const scheduler = yield* CircleChatStructuringScheduler;

  const pending =
    Array.isNonEmptyReadonlyArray(request.unfiledMessageIds) ||
    Array.isNonEmptyReadonlyArray(request.filedMessageIds ?? []) ||
    Array.isNonEmptyReadonlyArray(request.conversationIds) ||
    request.recheck !== undefined ||
    request.smalltalkRewindEntryId !== undefined;

  yield* scheduler.schedule(request).pipe(Effect.when(() => pending));
});
