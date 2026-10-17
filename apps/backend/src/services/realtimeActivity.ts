import type { TypingScope } from "@reintersect/effect/schema";
import type {
  AgentConversationViewingSignalOptions,
  CircleChatViewingSignalOptions,
  FocusSignalOptions,
  MessageViewingSignalOptions,
  OnlinePulseOptions,
  OnlineSignalOptions,
  PublishSignalOptions,
  RemoveSignalOptions,
  TypingSignalOptions,
  ViewingSignalOptions,
  WriteSignalOptions,
} from "#services/types";
import { RedisError, RedisGenericCause } from "@reintersect/effect/errors";
import {
  ActivityInvalidationSchema,
  activityScopeKey,
  agentConversationViewingRedisKey,
  circleChatViewingRedisKey,
  memberFocusedRedisKey,
  messageViewingRedisKey,
  ONLINE_RELEASE_GRACE,
  ONLINE_SCOPE_KEY,
  ONLINE_TTL,
  orgActivityChannel,
  orgIdleRedisKey,
  orgOnlineRedisKey,
  presenceInstanceMember,
  REALTIME_ACTIVITY_FOCUS_TTL,
  REALTIME_ACTIVITY_VIEWING_TTL,
  TYPING_TTL,
  typingRedisKey,
  viewingRedisKey,
} from "@reintersect/effect/schema";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Clock, Duration, Effect, Option, Schema } from "effect";

/** `memberId:connectionId` instance members → distinct member ids. */
const distinctMemberIds = (instances: readonly string[]): string[] =>
  [...new Set(instances.map((instance) => instance.split(":", 1)[0]))].filter(Boolean);

export class RealtimeActivityService extends Effect.Service<RealtimeActivityService>()(
  "@reintersect/backend/services/RealtimeActivityService",
  {
    effect: Effect.gen(function* () {
      const redis = yield* RedisClientService;
      const connection = redis.getConnection;

      const tryRedis = <A>(operation: string, run: () => Promise<A>) =>
        Effect.tryPromise({
          try: run,
          catch: (error) =>
            new RedisError({
              cause: new RedisGenericCause({
                originalError: Option.some(error),
                message: `Realtime activity ${operation} failed`,
              }),
            }),
        });

      const encodeInvalidation = Schema.encode(Schema.parseJson(ActivityInvalidationSchema));

      const writeSignal = Effect.fn("realtimeActivity.writeSignal")(function* ({
        key,
        actor,
        ttl,
      }: WriteSignalOptions) {
        const now = yield* Clock.currentTimeMillis;
        const coarseExpiry = Duration.toSeconds(Duration.times(ttl, 2));
        yield* tryRedis("write signal", async () => {
          await connection
            .multi()
            .zadd(key, now, presenceInstanceMember(actor))
            .expire(key, coarseExpiry)
            .exec();
        });
      });

      const writeSignalAndPublish = Effect.fn("realtimeActivity.writeSignalAndPublish")(function* ({
        key,
        actor,
        ttl,
        orgId,
        scopeKey,
      }: PublishSignalOptions) {
        const now = yield* Clock.currentTimeMillis;
        const coarseExpiry = Duration.toSeconds(Duration.times(ttl, 2));
        const invalidation = yield* encodeInvalidation({ scopeKey }).pipe(Effect.orDie);
        yield* tryRedis("write signal and publish invalidation", async () => {
          await connection
            .multi()
            .zadd(key, now, presenceInstanceMember(actor))
            .expire(key, coarseExpiry)
            .publish(orgActivityChannel(orgId), invalidation)
            .exec();
        });
      });

      const removeSignalAndPublish = Effect.fn("realtimeActivity.removeSignalAndPublish")(
        function* ({ key, actor, orgId, scopeKey }: RemoveSignalOptions) {
          const invalidation = yield* encodeInvalidation({ scopeKey }).pipe(Effect.orDie);
          yield* tryRedis("remove signal and publish invalidation", async () => {
            await connection
              .multi()
              .zrem(key, presenceInstanceMember(actor))
              .publish(orgActivityChannel(orgId), invalidation)
              .exec();
          });
        },
      );

      const removeSignal = Effect.fn("realtimeActivity.removeSignal")(function* ({
        key,
        actor,
      }: Pick<RemoveSignalOptions, "actor" | "key">) {
        yield* tryRedis("remove signal", async () => {
          await connection.zrem(key, presenceInstanceMember(actor));
        });
      });

      const liveInstances = Effect.fn("realtimeActivity.liveInstances")(function* (
        key: string,
        ttl: Duration.Duration,
      ) {
        const now = yield* Clock.currentTimeMillis;
        const cutoff = now - Duration.toMillis(ttl);
        return yield* tryRedis("zrange", async () => {
          await connection.zremrangebyscore(key, "-inf", cutoff);
          return await connection.zrange(key, 0, -1);
        });
      });

      return {
        /** Record (or heartbeat) a typing signal for one connection. */
        pulseTyping: Effect.fn("realtimeActivity.pulseTyping")(function* ({
          scope,
          actor,
          orgId,
          silent,
        }: TypingSignalOptions) {
          if (silent) {
            yield* writeSignal({
              key: typingRedisKey(scope, actor.memberId),
              actor,
              ttl: TYPING_TTL,
            });
            return;
          }
          yield* writeSignalAndPublish({
            key: typingRedisKey(scope, actor.memberId),
            actor,
            ttl: TYPING_TTL,
            orgId,
            scopeKey: activityScopeKey(scope, actor.memberId),
          });
        }),

        /** Remove one connection's typing signal; other tabs are unaffected. */
        stopTyping: Effect.fn("realtimeActivity.stopTyping")(function* ({
          scope,
          actor,
          orgId,
        }: TypingSignalOptions) {
          yield* removeSignalAndPublish({
            key: typingRedisKey(scope, actor.memberId),
            actor,
            orgId,
            scopeKey: activityScopeKey(scope, actor.memberId),
          });
        }),

        /** Record (or heartbeat) a viewing signal for one connection. */
        pulseViewing: Effect.fn("realtimeActivity.pulseViewing")(function* ({
          postId,
          actor,
          orgId,
          silent,
        }: ViewingSignalOptions) {
          const scopeKey = activityScopeKey({ kind: "postViewing", postId }, actor.memberId);
          if (silent) {
            yield* writeSignal({
              key: viewingRedisKey(postId),
              actor,
              ttl: REALTIME_ACTIVITY_VIEWING_TTL,
            });
            return;
          }
          yield* writeSignalAndPublish({
            key: viewingRedisKey(postId),
            actor,
            ttl: REALTIME_ACTIVITY_VIEWING_TTL,
            orgId,
            scopeKey,
          });
        }),

        /** Remove one connection's viewing signal. */
        stopViewing: Effect.fn("realtimeActivity.stopViewing")(function* ({
          postId,
          actor,
          orgId,
        }: ViewingSignalOptions) {
          yield* removeSignalAndPublish({
            key: viewingRedisKey(postId),
            actor,
            orgId,
            scopeKey: activityScopeKey({ kind: "postViewing", postId }, actor.memberId),
          });
        }),

        /** Record (or heartbeat) that one connection is viewing a DM conversation. */
        pulseMessageViewing: Effect.fn("realtimeActivity.pulseMessageViewing")(function* ({
          memberId,
          actor,
        }: MessageViewingSignalOptions) {
          yield* writeSignal({
            key: messageViewingRedisKey(actor.memberId, memberId),
            actor,
            ttl: REALTIME_ACTIVITY_VIEWING_TTL,
          });
        }),

        /** Remove one connection's DM viewing signal. */
        stopMessageViewing: Effect.fn("realtimeActivity.stopMessageViewing")(function* ({
          memberId,
          actor,
        }: MessageViewingSignalOptions) {
          yield* removeSignal({
            key: messageViewingRedisKey(actor.memberId, memberId),
            actor,
          });
        }),

        pulseAgentConversationViewing: Effect.fn("realtimeActivity.pulseAgentConversationViewing")(
          function* ({ conversationId, actor }: AgentConversationViewingSignalOptions) {
            yield* writeSignal({
              key: agentConversationViewingRedisKey(conversationId),
              actor,
              ttl: REALTIME_ACTIVITY_VIEWING_TTL,
            });
          },
        ),

        stopAgentConversationViewing: Effect.fn("realtimeActivity.stopAgentConversationViewing")(
          function* ({ conversationId, actor }: AgentConversationViewingSignalOptions) {
            yield* removeSignal({
              key: agentConversationViewingRedisKey(conversationId),
              actor,
            });
          },
        ),

        pulseCircleChatViewing: Effect.fn("realtimeActivity.pulseCircleChatViewing")(function* ({
          teamId,
          actor,
        }: CircleChatViewingSignalOptions) {
          yield* writeSignal({
            key: circleChatViewingRedisKey(teamId),
            actor,
            ttl: REALTIME_ACTIVITY_VIEWING_TTL,
          });
        }),

        stopCircleChatViewing: Effect.fn("realtimeActivity.stopCircleChatViewing")(function* ({
          teamId,
          actor,
        }: CircleChatViewingSignalOptions) {
          yield* removeSignal({ key: circleChatViewingRedisKey(teamId), actor });
        }),

        /** Record (or heartbeat) that one dashboard connection is focused. */
        pulseFocused: Effect.fn("realtimeActivity.pulseFocused")(function* ({
          actor,
        }: FocusSignalOptions) {
          yield* writeSignal({
            key: memberFocusedRedisKey(actor.memberId),
            actor,
            ttl: REALTIME_ACTIVITY_FOCUS_TTL,
          });
        }),

        /** Remove one dashboard connection's focused signal. */
        stopFocused: Effect.fn("realtimeActivity.stopFocused")(function* ({
          actor,
        }: FocusSignalOptions) {
          yield* removeSignal({
            key: memberFocusedRedisKey(actor.memberId),
            actor,
          });
        }),

        pulseOnline: Effect.fn("realtimeActivity.pulseOnline")(function* ({
          actor,
          orgId,
          idle,
          silent,
        }: OnlinePulseOptions) {
          const now = yield* Clock.currentTimeMillis;
          const instance = presenceInstanceMember(actor);
          const onlineKey = orgOnlineRedisKey(orgId);
          const idleKey = orgIdleRedisKey(orgId);
          const coarseExpiry = Duration.toSeconds(Duration.times(ONLINE_TTL, 2));
          const invalidation = yield* encodeInvalidation({ scopeKey: ONLINE_SCOPE_KEY }).pipe(
            Effect.orDie,
          );

          yield* tryRedis("pulse online", async () => {
            const transaction = connection
              .multi()
              .zadd(onlineKey, now, instance)
              .expire(onlineKey, coarseExpiry);
            const withIdle = idle
              ? transaction.zadd(idleKey, now, instance).expire(idleKey, coarseExpiry)
              : transaction.zrem(idleKey, instance);
            const withPublish = silent
              ? withIdle
              : withIdle.publish(orgActivityChannel(orgId), invalidation);
            await withPublish.exec();
          });
        }),

        releaseOnline: Effect.fn("realtimeActivity.releaseOnline")(function* ({
          actor,
          orgId,
        }: OnlineSignalOptions) {
          const now = yield* Clock.currentTimeMillis;
          const instance = presenceInstanceMember(actor);
          const expiringScore =
            now - Duration.toMillis(ONLINE_TTL) + Duration.toMillis(ONLINE_RELEASE_GRACE);
          yield* tryRedis("release online", async () => {
            await connection
              .multi()
              .zadd(orgOnlineRedisKey(orgId), "XX", "LT", expiringScore, instance)
              .zadd(orgIdleRedisKey(orgId), "XX", "LT", expiringScore, instance)
              .exec();
          });
        }),

        hideOnline: Effect.fn("realtimeActivity.hideOnline")(function* ({
          actor,
          orgId,
        }: OnlineSignalOptions) {
          const instance = presenceInstanceMember(actor);
          const invalidation = yield* encodeInvalidation({ scopeKey: ONLINE_SCOPE_KEY }).pipe(
            Effect.orDie,
          );

          yield* tryRedis("hide online", async () => {
            await connection
              .multi()
              .zrem(orgOnlineRedisKey(orgId), instance)
              .zrem(orgIdleRedisKey(orgId), instance)
              .publish(orgActivityChannel(orgId), invalidation)
              .exec();
          });
        }),

        onlinePresence: Effect.fn("realtimeActivity.onlinePresence")(function* (orgId: string) {
          const onlineInstances = yield* liveInstances(orgOnlineRedisKey(orgId), ONLINE_TTL);
          const idleInstances = new Set(yield* liveInstances(orgIdleRedisKey(orgId), ONLINE_TTL));
          const memberIds = distinctMemberIds(onlineInstances);
          const activeMemberIds = new Set(
            distinctMemberIds(onlineInstances.filter((instance) => !idleInstances.has(instance))),
          );

          return {
            memberIds,
            idleMemberIds: memberIds.filter((memberId) => !activeMemberIds.has(memberId)),
          };
        }),

        /**
         * Distinct member ids currently typing in the scope, unfiltered.
         * Cleans stale entries before reading. The broker computes this once
         * per scope and adjusts per receiver. DM keys are canonical over both
         * members, so any participant's member id resolves the same key.
         */
        typingMembers: Effect.fn("realtimeActivity.typingMembers")(function* (
          scope: TypingScope,
          anyMemberId: string,
        ) {
          const instances = yield* liveInstances(typingRedisKey(scope, anyMemberId), TYPING_TTL);
          return distinctMemberIds(instances);
        }),

        /**
         * Distinct member ids currently viewing the post, unfiltered. Cleans
         * stale entries before reading.
         */
        viewingMembers: Effect.fn("realtimeActivity.viewingMembers")(function* (postId: string) {
          const instances = yield* liveInstances(
            viewingRedisKey(postId),
            REALTIME_ACTIVITY_VIEWING_TTL,
          );
          return distinctMemberIds(instances);
        }),

        /** Compatibility wrapper for callers that need a receiver-filtered typing list. */
        typingSnapshot: Effect.fn("realtimeActivity.typingSnapshot")(function* (
          scope: TypingScope,
          selfMemberId: string,
        ) {
          const instances = yield* liveInstances(typingRedisKey(scope, selfMemberId), TYPING_TTL);
          return distinctMemberIds(instances).filter((memberId) => memberId !== selfMemberId);
        }),

        /** Compatibility wrapper for callers that need a receiver-filtered viewing list. */
        viewingSnapshot: Effect.fn("realtimeActivity.viewingSnapshot")(function* (
          postId: string,
          selfMemberId: string,
        ) {
          const instances = yield* liveInstances(
            viewingRedisKey(postId),
            REALTIME_ACTIVITY_VIEWING_TTL,
          );
          return distinctMemberIds(instances).filter((memberId) => memberId !== selfMemberId);
        }),
      };
    }),
  },
) {}
