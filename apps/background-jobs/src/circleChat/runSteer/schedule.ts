import type { QuietWindowActivity } from "#lib/jobs/quietWindow";
import { Array, Effect, Option } from "effect";
import { StructuringScheduling } from "#circleChat/jobs/scheduling";
import { liveRunsForPost } from "./liveRuns";

export interface FiledMessagePlacement {
  readonly toPostId: string | null;
}

export interface SteerRunsForFilingOptions {
  readonly filed: ReadonlyArray<FiledMessagePlacement>;
  readonly activity: QuietWindowActivity;
}

export const steerRunsForFiling = Effect.fn("circleChat.runSteer.forFiling")(function* ({
  filed,
  activity,
}: SteerRunsForFilingOptions) {
  const scheduling = yield* StructuringScheduling;

  const postIds = Array.dedupe(
    Array.filterMap(filed, ({ toPostId }) => Option.fromNullable(toPostId)),
  );
  const runs = yield* Effect.forEach(postIds, liveRunsForPost, { concurrency: 4 }).pipe(
    Effect.map(Array.flatten),
  );

  yield* Effect.annotateCurrentSpan({ "circle_chat.run_steer_runs": runs.length });
  yield* Effect.forEach(
    runs,
    ({ runId }) =>
      scheduling.advanceRunSteer({ runId, activity }).pipe(
        Effect.catchTags({
          RedisError: (cause) =>
            Effect.logWarning("Couldn't advance a run's steering window", { runId, cause }),
          AddJobError: (cause) =>
            Effect.logWarning("Couldn't advance a run's steering window", { runId, cause }),
          GetQueueError: (cause) =>
            Effect.logWarning("Couldn't advance a run's steering window", { runId, cause }),
        }),
      ),
    { discard: true },
  );
});
