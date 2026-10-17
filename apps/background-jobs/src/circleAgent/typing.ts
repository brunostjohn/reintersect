import type { TypingScope } from "@reintersect/effect/schema";
import type { ChainableCommander } from "ioredis";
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
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Array, Clock, Duration, Effect, Fiber, Option, pipe, Schedule, Schema } from "effect";

export const AGENT_TYPING_HEARTBEAT = Duration.seconds(3);

const AGENT_TYPING_WRITE_TIMEOUT = Duration.seconds(2);

const TYPING_KEY_EXPIRY_SECONDS = Duration.toSeconds(Duration.times(TYPING_TTL, 2));

const encodeInvalidation = Schema.encode(Schema.parseJson(ActivityInvalidationSchema));

export interface AgentTypingTurn {
  readonly postId: string;
  readonly threadRootId: string | null;
}

export interface AgentTypingScopesOptions extends AgentTypingTurn {
  readonly chatTeamId: Option.Option<string>;
}

export interface AgentTypingOptions {
  readonly scopes: Array.NonEmptyReadonlyArray<TypingScope>;
  readonly orgId: string;
  readonly turnId: string;
}

export interface DirectAgentTypingOptions {
  readonly memberIds: readonly [string, string];
  readonly orgId: string;
  readonly turnId: string;
}

interface AgentTypingTarget extends AgentTypingOptions {
  readonly scopeSelfId: string;
}

interface TypingEntries {
  readonly keys: ReadonlyArray<string>;
  readonly member: string;
}

interface HeldTypingEntries extends TypingEntries {
  readonly now: number;
}

interface TypingAnnouncement {
  readonly channel: string;
  readonly invalidations: ReadonlyArray<string>;
}

export const agentTypingScope = ({ postId, threadRootId }: AgentTypingTurn) =>
  Option.match(Option.fromNullable(threadRootId), {
    onNone: () => ({ kind: "post", postId }) satisfies TypingScope,
    onSome: (commentId) => ({ kind: "reply", postId, commentId }) satisfies TypingScope,
  });

export const agentTypingScopes = ({ chatTeamId, ...turn }: AgentTypingScopesOptions) =>
  Option.match(chatTeamId, {
    onNone: () => Array.make(agentTypingScope(turn)),
    onSome: (teamId) =>
      Array.make({ kind: "circle", teamId } satisfies TypingScope, agentTypingScope(turn)),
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

const typingEntries = ({ scopes, scopeSelfId, turnId }: AgentTypingTarget) => ({
  keys: Array.map(scopes, (scope) => typingRedisKey(scope, scopeSelfId)),
  member: presenceInstanceMember({ memberId: CIRCLE_AGENT_ACTOR_ID, connectionId: turnId }),
});

const typingAnnouncement = ({ scopes, scopeSelfId, orgId }: AgentTypingTarget) =>
  Effect.forEach(scopes, (scope) =>
    encodeInvalidation({ scopeKey: activityScopeKey(scope, scopeSelfId) }),
  ).pipe(
    Effect.orDie,
    Effect.map((invalidations) => ({ channel: orgActivityChannel(orgId), invalidations })),
  );

const holdEntries = (pipeline: ChainableCommander, { keys, member, now }: HeldTypingEntries) =>
  Array.reduce(keys, pipeline, (held, key) =>
    held.zadd(key, now, member).expire(key, TYPING_KEY_EXPIRY_SECONDS),
  );

const dropEntries = (pipeline: ChainableCommander, { keys, member }: TypingEntries) =>
  Array.reduce(keys, pipeline, (dropped, key) => dropped.zrem(key, member));

const announce = (pipeline: ChainableCommander, { channel, invalidations }: TypingAnnouncement) =>
  Array.reduce(invalidations, pipeline, (announced, invalidation) =>
    announced.publish(channel, invalidation),
  );

const scopeKinds = ({ scopes }: AgentTypingTarget) =>
  pipe(
    scopes,
    Array.map(({ kind }) => kind),
    Array.join(","),
  );

const logTypingFailure = (message: string, options: AgentTypingTarget) => (error: unknown) =>
  Effect.logWarning(message, error).pipe(
    Effect.annotateLogs({
      orgId: options.orgId,
      turnId: options.turnId,
      scopeKinds: scopeKinds(options),
    }),
  );

const annotateTypingSpan = (options: AgentTypingTarget) =>
  Effect.annotateCurrentSpan({
    orgId: options.orgId,
    turnId: options.turnId,
    scopeKinds: scopeKinds(options),
  });

const startAgentTyping = Effect.fn("circleAgent.typing.start")(function* (
  options: AgentTypingTarget,
) {
  const redis = yield* RedisClientService;

  yield* annotateTypingSpan(options);

  const now = yield* Clock.currentTimeMillis;
  const announcement = yield* typingAnnouncement(options);
  const entries = typingEntries(options);

  return yield* typingRedis("start", () =>
    announce(holdEntries(redis.getConnection.multi(), { ...entries, now }), announcement).exec(),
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
  options: AgentTypingTarget,
) {
  const redis = yield* RedisClientService;

  const now = yield* Clock.currentTimeMillis;
  const entries = typingEntries(options);

  yield* typingRedis("refresh", () =>
    holdEntries(redis.getConnection.multi(), { ...entries, now }).exec(),
  ).pipe(
    Effect.catchTag("RedisError", logTypingFailure("Failed to refresh the agent typing", options)),
  );
});

const stopAgentTyping = Effect.fn("circleAgent.typing.stop")(function* (
  options: AgentTypingTarget,
) {
  const redis = yield* RedisClientService;

  yield* annotateTypingSpan(options);

  const announcement = yield* typingAnnouncement(options);
  const entries = typingEntries(options);

  yield* typingRedis("stop", () =>
    announce(dropEntries(redis.getConnection.multi(), entries), announcement).exec(),
  ).pipe(
    Effect.timeout(AGENT_TYPING_WRITE_TIMEOUT),
    Effect.catchTags({
      RedisError: logTypingFailure("Failed to clear the agent typing", options),
      TimeoutException: logTypingFailure("Timed out clearing the agent typing", options),
    }),
  );
});

const typingWhile =
  (options: AgentTypingTarget) =>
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

export const withAgentTyping = (options: AgentTypingOptions) =>
  typingWhile({ ...options, scopeSelfId: CIRCLE_AGENT_ACTOR_ID });

export const withDirectAgentTyping = ({
  memberIds: [left, right],
  orgId,
  turnId,
}: DirectAgentTypingOptions) =>
  typingWhile({
    scopes: [{ kind: "message", memberId: left }],
    scopeSelfId: right,
    orgId,
    turnId,
  });
