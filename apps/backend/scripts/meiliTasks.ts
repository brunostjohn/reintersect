import type { Meilisearch, Task } from "meilisearch";
import { Duration, Effect, Schedule, Schema } from "effect";
import { MeilisearchApiError } from "meilisearch";

const MEILISEARCH_TASK_WAIT_TIMEOUT = Duration.minutes(30);
const MEILISEARCH_TASK_POLL_INITIAL_DELAY = Duration.millis(100);
const MEILISEARCH_TASK_POLL_MAX_DELAY = Duration.seconds(1);
const MEILISEARCH_RATE_LIMIT_RETRY_BASE_DELAY = Duration.millis(500);
const MEILISEARCH_RATE_LIMIT_RETRIES = 6;
const TOO_MANY_REQUESTS = 429;

class MeilisearchTaskReadFailed extends Schema.TaggedError<MeilisearchTaskReadFailed>()(
  "MeilisearchTaskReadFailed",
  { rateLimited: Schema.Boolean, message: Schema.String },
) {}

const taskPollSchedule = Schedule.identity<Task>().pipe(
  Schedule.zipLeft(
    Schedule.exponential(MEILISEARCH_TASK_POLL_INITIAL_DELAY, 2).pipe(
      Schedule.union(Schedule.spaced(MEILISEARCH_TASK_POLL_MAX_DELAY)),
      Schedule.jittered,
    ),
  ),
);

const rateLimitRetrySchedule = Schedule.exponential(
  MEILISEARCH_RATE_LIMIT_RETRY_BASE_DELAY,
  2,
).pipe(Schedule.jittered, Schedule.intersect(Schedule.recurs(MEILISEARCH_RATE_LIMIT_RETRIES)));

const assertTaskSucceeded = (task: Task) => {
  if (task.status !== "succeeded") {
    throw new Error(
      `Meilisearch task ${task.uid} finished with status ${task.status}: ${task.error?.message ?? "unknown error"}`,
    );
  }
  return task;
};

const settledTask = Effect.fn("meiliScripts.waitForTask")(function* (
  meili: Meilisearch,
  taskUid: number,
) {
  const readTask = Effect.tryPromise({
    try: (signal) => meili.tasks.getTask(taskUid, { signal }),
    catch: (error) =>
      new MeilisearchTaskReadFailed({
        rateLimited:
          error instanceof MeilisearchApiError && error.response.status === TOO_MANY_REQUESTS,
        message: `Failed to read Meilisearch task ${taskUid}`,
      }),
  }).pipe(Effect.retry({ schedule: rateLimitRetrySchedule, while: (error) => error.rateLimited }));

  return yield* readTask.pipe(
    Effect.repeat({
      schedule: taskPollSchedule,
      until: (task) => task.status !== "enqueued" && task.status !== "processing",
    }),
    Effect.timeout(MEILISEARCH_TASK_WAIT_TIMEOUT),
  );
});

export const waitForMeilisearchTask = async (meili: Meilisearch, taskUid: number) =>
  assertTaskSucceeded(await Effect.runPromise(settledTask(meili, taskUid)));

export const waitForMeilisearchTasks = async (
  meili: Meilisearch,
  taskUids: ReadonlyArray<number>,
) =>
  (await Effect.runPromise(Effect.forEach(taskUids, (taskUid) => settledTask(meili, taskUid)))).map(
    assertTaskSucceeded,
  );
