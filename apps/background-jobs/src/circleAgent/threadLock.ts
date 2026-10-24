import { RedisClientService } from "@reintersect/effect/services/redis";
import { Duration, Effect, Schema } from "effect";

const TOP_LEVEL_THREAD = "top";

export const CIRCLE_AGENT_THREAD_RETRY_DELAY = Duration.seconds(5);

export const CIRCLE_AGENT_THREAD_WAIT_LIMIT = Duration.minutes(30);

export const CIRCLE_AGENT_THREAD_WAITER_LIVENESS = Duration.minutes(1);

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

export const circleAgentUnpromptedLockId = (postId: string) => `circle-agent-unprompted:${postId}`;

interface HoldLockOptions {
  readonly lockId: string;
  readonly thread: CircleAgentThreadKey;
}

const holdLock = ({ lockId, thread }: HoldLockOptions) =>
  Effect.flatMap(RedisClientService, (redis) =>
    redis.synchronizedMutex(lockId).lock.pipe(
      Effect.catchTag("MutexLockAlreadyHeldError", () =>
        Effect.fail(
          new CircleAgentThreadBusyError({
            postId: thread.postId,
            threadRootId: thread.threadRootId,
          }),
        ),
      ),
    ),
  );

export const holdCircleAgentThreadLock = Effect.fn("circleAgent.threadLock")(function* (
  thread: CircleAgentThreadKey,
) {
  yield* Effect.annotateCurrentSpan({
    "circle_agent.post_id": thread.postId,
    "circle_agent.thread_root_id": thread.threadRootId ?? TOP_LEVEL_THREAD,
  });

  yield* holdLock({ lockId: circleAgentThreadLockId(thread), thread });
});

export const holdCircleAgentUnpromptedLock = Effect.fn("circleAgent.unpromptedLock")(function* (
  postId: string,
) {
  yield* Effect.annotateCurrentSpan({ "circle_agent.post_id": postId });

  yield* holdLock({
    lockId: circleAgentUnpromptedLockId(postId),
    thread: { postId, threadRootId: null },
  });
});
