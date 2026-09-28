import type { TypingScope } from "@reintersect/effect/schema";
import { RedisError, RedisGenericCause } from "@reintersect/effect/errors";
import {
  ActivityInvalidationSchema,
  activityScopeKey,
  CIRCLE_AGENT_ACTOR_ID,
  orgActivityChannel,
  presenceInstanceMember,
  TYPING_TTL,
  typingRedisKey,
} from "@reintersect/effect/schema";
import { RedisClientService } from "@reintersect/effect/services";
import { Clock, Duration, Effect, Fiber, Option, Schedule, Schema } from "effect";

export const AGENT_TYPING_HEARTBEAT = Duration.seconds(3);

const AGENT_TYPING_WRITE_TIMEOUT = Duration.seconds(2);

const TYPING_KEY_EXPIRY_SECONDS = Duration.toSeconds(Duration.times(TYPING_TTL, 2));

export interface AgentTypingTurn {
  readonly postId: string;
  readonly threadRootId: string | null;
}

export interface AgentTypingOptions {
  readonly scope: TypingScope;
  readonly orgId: string;
  readonly turnId: string;
}

export const agentTypingScope = ({ postId, threadRootId }: AgentTypingTurn) =>
  Option.match(Option.fromNullable(threadRootId), {
    onNone: () => ({ kind: "post", postId }) satisfies TypingScope,
    onSome: (commentId) => ({ kind: "reply", postId, commentId }) satisfies TypingScope,
  });

const typingRedis = (operation: string, run: () => Promise<unknown>) =>
  Effect.tryPromise({
    try: run,
    catch: (error) =>
      new RedisError({
        cause: new RedisGenericCause({
          originalError: error,
          message: `Agent typing ${operation} failed`,
        }),
      }),
  });

const typingEntry = ({ scope, turnId }: AgentTypingOptions) => ({
  key: typingRedisKey(scope, CIRCLE_AGENT_ACTOR_ID),
  member: presenceInstanceMember({ memberId: CIRCLE_AGENT_ACTOR_ID, connectionId: turnId }),
});

const encodedInvalidation = ({ scope }: AgentTypingOptions) =>
  Schema.encode(Schema.parseJson(ActivityInvalidationSchema))({
    scopeKey: activityScopeKey(scope, CIRCLE_AGENT_ACTOR_ID),
  }).pipe(Effect.orDie);

const logTypingFailure = (message: string, options: AgentTypingOptions) => (error: unknown) =>
  Effect.logWarning(message, error).pipe(
    Effect.annotateLogs({
      orgId: options.orgId,
      turnId: options.turnId,
      scopeKind: options.scope.kind,
    }),
  );

const annotateTypingSpan = (options: AgentTypingOptions) =>
  Effect.annotateCurrentSpan({
    orgId: options.orgId,
    turnId: options.turnId,
    scopeKind: options.scope.kind,
  });

const startAgentTyping = Effect.fn("circleAgent.typing.start")(function* (
  options: AgentTypingOptions,
) {
  const redis = yield* RedisClientService;

  yield* annotateTypingSpan(options);

  const now = yield* Clock.currentTimeMillis;
  const invalidation = yield* encodedInvalidation(options);
  const { key, member } = typingEntry(options);

  return yield* typingRedis("start", () =>
    redis.getConnection
      .multi()
      .zadd(key, now, member)
      .expire(key, TYPING_KEY_EXPIRY_SECONDS)
      .publish(orgActivityChannel(options.orgId), invalidation)
      .exec(),
  ).pipe(
    Effect.timeout(AGENT_TYPING_WRITE_TIMEOUT),
    Effect.as(true),
    Effect.catchTags({
      RedisError: (error) =>
        logTypingFailure("Failed to show the agent typing", options)(error).pipe(Effect.as(false)),
      TimeoutException: (error) =>
        logTypingFailure(
          "Timed out showing the agent typing",
          options,
        )(error).pipe(Effect.as(false)),
    }),
  );
});

const refreshAgentTyping = Effect.fn("circleAgent.typing.refresh")(function* (
  options: AgentTypingOptions,
) {
  const redis = yield* RedisClientService;

  const now = yield* Clock.currentTimeMillis;
  const { key, member } = typingEntry(options);

  yield* typingRedis("refresh", () =>
    redis.getConnection
      .multi()
      .zadd(key, now, member)
      .expire(key, TYPING_KEY_EXPIRY_SECONDS)
      .exec(),
  ).pipe(
    Effect.catchTag("RedisError", logTypingFailure("Failed to refresh the agent typing", options)),
  );
});

const stopAgentTyping = Effect.fn("circleAgent.typing.stop")(function* (
  options: AgentTypingOptions,
) {
  const redis = yield* RedisClientService;

  yield* annotateTypingSpan(options);

  const invalidation = yield* encodedInvalidation(options);
  const { key, member } = typingEntry(options);

  yield* typingRedis("stop", () =>
    redis.getConnection
      .multi()
      .zrem(key, member)
      .publish(orgActivityChannel(options.orgId), invalidation)
      .exec(),
  ).pipe(
    Effect.timeout(AGENT_TYPING_WRITE_TIMEOUT),
    Effect.catchTags({
      RedisError: logTypingFailure("Failed to clear the agent typing", options),
      TimeoutException: logTypingFailure("Timed out clearing the agent typing", options),
    }),
  );
});

export const withAgentTyping =
  (options: AgentTypingOptions) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.acquireUseRelease(
      startAgentTyping(options).pipe(
        Effect.flatMap((started) =>
          Effect.when(
            refreshAgentTyping(options).pipe(
              Effect.delay(AGENT_TYPING_HEARTBEAT),
              Effect.repeat(Schedule.forever),
              Effect.interruptible,
              Effect.fork,
            ),
            () => started,
          ),
        ),
      ),
      () => effect,
      (heartbeat) =>
        Option.match(heartbeat, {
          onNone: () => Effect.void,
          onSome: (fiber) => Fiber.interrupt(fiber).pipe(Effect.zipRight(stopAgentTyping(options))),
        }),
    );
