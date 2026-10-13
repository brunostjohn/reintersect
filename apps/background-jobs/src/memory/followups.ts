import type { MemoryScope } from "@reintersect/agent-memory";
import type { AddJobError, GetQueueError } from "#exports/errors/index";
import { scopeKey } from "@reintersect/agent-memory";
import { Array, Effect, FiberRef } from "effect";
import { MemoryScheduling } from "#memory/scheduling";

export const MemoryFollowupsBestEffort = FiberRef.unsafeMake(false);

const onEnqueueFailure = (error: AddJobError | GetQueueError) =>
  Effect.if(FiberRef.get(MemoryFollowupsBestEffort), {
    onTrue: () =>
      Effect.logWarning("Memory persisted but a followup could not be scheduled", {
        errorTag: error._tag,
      }),
    onFalse: () => Effect.fail(error),
  });

export const scheduleMemoryFollowup = (
  scheduled: Effect.Effect<void, AddJobError | GetQueueError>,
) =>
  scheduled.pipe(
    Effect.catchTags({
      AddJobError: onEnqueueFailure,
      GetQueueError: onEnqueueFailure,
    }),
  );

const onProfileRefreshEnqueueFailure = (error: AddJobError | GetQueueError) =>
  Effect.logWarning("Memory changed but its profile refresh could not be scheduled", {
    errorTag: error._tag,
  });

export const refreshProfilesPromptly = Effect.fn("memory.refreshProfilesPromptly")(function* (
  scopes: ReadonlyArray<MemoryScope>,
) {
  const memoryScheduling = yield* MemoryScheduling;

  const distinct = Array.dedupeWith(
    scopes,
    (left, right) =>
      left.organizationId === right.organizationId && scopeKey(left) === scopeKey(right),
  );

  yield* Effect.annotateCurrentSpan({ "memory.profile.prompt_refreshes": distinct.length });
  yield* Effect.forEach(
    distinct,
    (scope) =>
      memoryScheduling
        .scheduleProfileRefresh({
          bypassThrottle: true,
          organizationId: scope.organizationId,
          scopeKey: scopeKey(scope),
        })
        .pipe(
          Effect.catchTags({
            AddJobError: onProfileRefreshEnqueueFailure,
            GetQueueError: onProfileRefreshEnqueueFailure,
          }),
        ),
    { concurrency: 1, discard: true },
  );
});
