import type { AddJobError, GetQueueError } from "#exports/errors/index";
import { Effect, FiberRef } from "effect";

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
