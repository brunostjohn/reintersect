import type { ChainableCommander } from "ioredis";
import type {
  AgentTypingConnectionOptions,
  AgentTypingTarget,
  ChatMentionTypingOptions,
} from "./types";
import { Array, Clock, Duration, Effect, pipe, Schema } from "effect";
import { RedisError, RedisGenericCause } from "#errors/redis";
import { CIRCLE_AGENT_ACTOR_ID } from "#schema/circleAgent";
import {
  ActivityInvalidationSchema,
  activityScopeKey,
  orgActivityChannel,
  presenceInstanceMember,
  TYPING_TTL,
  typingRedisKey,
} from "#schema/realtimeActivity";
import { RedisClientService } from "#services/redis";

const AGENT_TYPING_WRITE_TIMEOUT = Duration.seconds(2);

const TYPING_KEY_EXPIRY_SECONDS = Duration.toSeconds(Duration.times(TYPING_TTL, 2));

const encodeInvalidation = Schema.encode(Schema.parseJson(ActivityInvalidationSchema));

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

export const agentTypingConnectionId = ({ sourceReplyId, turnId }: AgentTypingConnectionOptions) =>
  sourceReplyId ?? turnId;

export const agentTypingMember = (connectionId: string) =>
  presenceInstanceMember({ memberId: CIRCLE_AGENT_ACTOR_ID, connectionId });

export const chatMentionTyping = ({ orgId, teamId, messageId }: ChatMentionTypingOptions) =>
  ({
    scopes: [{ kind: "circle", teamId }],
    scopeSelfId: CIRCLE_AGENT_ACTOR_ID,
    orgId,
    connectionId: messageId,
  }) satisfies AgentTypingTarget;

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

const typingEntries = ({ scopes, scopeSelfId, connectionId }: AgentTypingTarget) => ({
  keys: Array.map(scopes, (scope) => typingRedisKey(scope, scopeSelfId)),
  member: agentTypingMember(connectionId),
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

const typingAnnotations = ({ orgId, connectionId, scopes }: AgentTypingTarget) => ({
  orgId,
  connectionId,
  scopeKinds: pipe(
    scopes,
    Array.map(({ kind }) => kind),
    Array.join(","),
  ),
});

const logTypingFailure = (message: string, target: AgentTypingTarget) => (error: unknown) =>
  Effect.logWarning(message, error).pipe(Effect.annotateLogs(typingAnnotations(target)));

export const holdAgentTyping = Effect.fn("agentTyping.hold")(function* (target: AgentTypingTarget) {
  const redis = yield* RedisClientService;

  yield* Effect.annotateCurrentSpan(typingAnnotations(target));

  const now = yield* Clock.currentTimeMillis;
  const announcement = yield* typingAnnouncement(target);
  const entries = typingEntries(target);

  return yield* typingRedis("hold", () =>
    announce(holdEntries(redis.getConnection.multi(), { ...entries, now }), announcement).exec(),
  ).pipe(
    Effect.timeout(AGENT_TYPING_WRITE_TIMEOUT),
    Effect.as(true),
    Effect.catchTags({
      RedisError: (error) =>
        logTypingFailure("Failed to show the agent typing", target)(error).pipe(Effect.as(false)),
      TimeoutException: (error) =>
        logTypingFailure(
          "Timed out showing the agent typing",
          target,
        )(error).pipe(Effect.as(false)),
    }),
  );
});

export const refreshAgentTyping = Effect.fn("agentTyping.refresh")(function* (
  target: AgentTypingTarget,
) {
  const redis = yield* RedisClientService;

  const now = yield* Clock.currentTimeMillis;
  const entries = typingEntries(target);

  yield* typingRedis("refresh", () =>
    holdEntries(redis.getConnection.multi(), { ...entries, now }).exec(),
  ).pipe(
    Effect.timeout(AGENT_TYPING_WRITE_TIMEOUT),
    Effect.catchTags({
      RedisError: logTypingFailure("Failed to refresh the agent typing", target),
      TimeoutException: logTypingFailure("Timed out refreshing the agent typing", target),
    }),
  );
});

export const dropAgentTyping = Effect.fn("agentTyping.drop")(function* (target: AgentTypingTarget) {
  const redis = yield* RedisClientService;

  yield* Effect.annotateCurrentSpan(typingAnnotations(target));

  const announcement = yield* typingAnnouncement(target);
  const entries = typingEntries(target);

  yield* typingRedis("drop", () =>
    announce(dropEntries(redis.getConnection.multi(), entries), announcement).exec(),
  ).pipe(
    Effect.timeout(AGENT_TYPING_WRITE_TIMEOUT),
    Effect.catchTags({
      RedisError: logTypingFailure("Failed to clear the agent typing", target),
      TimeoutException: logTypingFailure("Timed out clearing the agent typing", target),
    }),
  );
});
