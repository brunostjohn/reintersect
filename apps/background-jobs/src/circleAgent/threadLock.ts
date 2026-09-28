import { RedisClientService } from "@reintersect/effect/services";
import { Effect, Schedule, Schema } from "effect";

const TOP_LEVEL_THREAD = "top";

export const CIRCLE_AGENT_THREAD_LOCK_RETRY = Schedule.spaced("1 second").pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(60)),
);

export class CircleAgentThreadBusyError extends Schema.TaggedError<CircleAgentThreadBusyError>()(
  "CircleAgentThreadBusyError",
  { postId: Schema.String, threadRootId: Schema.NullOr(Schema.String) },
) {}

export interface CircleAgentThreadKey {
  readonly postId: string;
  readonly threadRootId: string | null;
}

export const circleAgentThreadLockId = ({ postId, threadRootId }: CircleAgentThreadKey) =>
  `circle-agent-thread:${postId}:${threadRootId ?? TOP_LEVEL_THREAD}`;

export const holdCircleAgentThreadLock = Effect.fn("circleAgent.threadLock")(function* (
  thread: CircleAgentThreadKey,
) {
  const redis = yield* RedisClientService;

  const mutex = redis.synchronizedMutex(circleAgentThreadLockId(thread));

  yield* Effect.annotateCurrentSpan({
    "circle_agent.post_id": thread.postId,
    "circle_agent.thread_root_id": thread.threadRootId ?? TOP_LEVEL_THREAD,
  });

  yield* mutex.lock.pipe(
    Effect.retry({
      schedule: CIRCLE_AGENT_THREAD_LOCK_RETRY,
      while: (error) => error._tag === "MutexLockAlreadyHeldError",
    }),
    Effect.catchTag("MutexLockAlreadyHeldError", () =>
      Effect.fail(
        new CircleAgentThreadBusyError({
          postId: thread.postId,
          threadRootId: thread.threadRootId,
        }),
      ),
    ),
  );
});
