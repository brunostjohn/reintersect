import type { MemberPresenceOverride, TypingScope } from "@reintersect/effect/schema";
import type { ActivitySession } from "#services/realtimeActivityAccess";
import { activePresenceOverride, activityScopeKey } from "@reintersect/effect/schema";
import { Clock, Duration, Effect, Option } from "effect";
import { RealtimeActivityAccessPolicy } from "#services/realtimeActivityAccess";

const AUTH_CACHE_TTL = Duration.seconds(30);

export interface CachedActivitySession extends ActivitySession {
  connectionId: string;
}

export interface PruneConnectionAccessOptions {
  agentConversationIds: ReadonlySet<string>;
  postIds: ReadonlySet<string>;
  typingScopeKeys: ReadonlySet<string>;
}

export type OnlineAccess = "denied" | "hidden" | "visible";

interface CachedMemberPresence {
  readonly expiresAt: number;
  readonly override: MemberPresenceOverride | null;
  readonly until: Date | null;
}

interface ConnectionAccessCache {
  memberPresence: CachedMemberPresence | null;
  agentConversationAccessExpiresAt: Map<string, number>;
  postAccessExpiresAt: Map<string, number>;
  typingScopeAccessExpiresAt: Map<string, number>;
}

const hasFreshAccess = (cache: Map<string, number>, key: string, now: number) => {
  const expiresAt = cache.get(key);
  if (expiresAt === undefined) return false;
  if (expiresAt <= now) {
    cache.delete(key);
    return false;
  }
  return true;
};

const rememberAccess = (cache: Map<string, number>, key: string, now: number) => {
  cache.set(key, now + Duration.toMillis(AUTH_CACHE_TTL));
};

const onlineAccessAt = ({ override, until }: CachedMemberPresence, now: number): OnlineAccess =>
  activePresenceOverride({ override, until, now }) === "invisible" ? "hidden" : "visible";

const pruneAccessCache = (cache: Map<string, number>, keep: ReadonlySet<string>, now: number) => {
  for (const [key, expiresAt] of cache) {
    if (expiresAt <= now || !keep.has(key)) cache.delete(key);
  }
};

export class RealtimeActivityAccessCache extends Effect.Service<RealtimeActivityAccessCache>()(
  "@reintersect/backend/services/RealtimeActivityAccessCache",
  {
    dependencies: [RealtimeActivityAccessPolicy.Default],

    effect: Effect.gen(function* () {
      const policy = yield* RealtimeActivityAccessPolicy;
      const connections = new Map<string, ConnectionAccessCache>();

      const cacheFor = (session: CachedActivitySession) => {
        let cache = connections.get(session.connectionId);
        if (!cache) {
          cache = {
            memberPresence: null,
            agentConversationAccessExpiresAt: new Map(),
            postAccessExpiresAt: new Map(),
            typingScopeAccessExpiresAt: new Map(),
          };
          connections.set(session.connectionId, cache);
        }
        return cache;
      };

      const accessiblePostIds = Effect.fn("realtimeActivityAccessCache.accessiblePostIds")(
        function* (postIds: readonly string[], session: CachedActivitySession) {
          const cache = cacheFor(session);
          const now = yield* Clock.currentTimeMillis;
          const requested = [...new Set(postIds)];
          const accessible = new Set<string>();
          const misses: string[] = [];

          for (const postId of requested) {
            if (hasFreshAccess(cache.postAccessExpiresAt, postId, now)) {
              accessible.add(postId);
            } else {
              misses.push(postId);
            }
          }

          if (misses.length === 0) return accessible;

          const fresh = yield* policy.accessiblePostIds(misses, session);
          for (const postId of misses) {
            if (fresh.has(postId)) {
              rememberAccess(cache.postAccessExpiresAt, postId, now);
              accessible.add(postId);
            } else {
              cache.postAccessExpiresAt.delete(postId);
            }
          }

          return accessible;
        },
      );

      const isPostAccessible = Effect.fn("realtimeActivityAccessCache.isPostAccessible")(function* (
        postId: string,
        session: CachedActivitySession,
      ) {
        const accessible = yield* accessiblePostIds([postId], session);
        return accessible.has(postId);
      });

      /**
       * The subset of scope keys the member may type in. Cache misses are
       * batched per scope kind: one query for posts, one for comments, one
       * for DM partners, one for circles — never a query per scope.
       */
      const allowedTypingScopes = Effect.fn("realtimeActivityAccessCache.allowedTypingScopes")(
        function* (scopes: ReadonlyMap<string, TypingScope>, session: CachedActivitySession) {
          const cache = cacheFor(session);
          const now = yield* Clock.currentTimeMillis;
          const allowed = new Set<string>();
          const misses = new Map<string, TypingScope>();

          for (const [scopeKey, scope] of scopes) {
            if (hasFreshAccess(cache.typingScopeAccessExpiresAt, scopeKey, now)) {
              allowed.add(scopeKey);
            } else {
              misses.set(scopeKey, scope);
            }
          }
          if (misses.size === 0) return allowed;

          const missed = [...misses.values()];
          const postIds = missed.flatMap((scope) => (scope.kind === "post" ? [scope.postId] : []));
          const comments = missed.flatMap((scope) => (scope.kind === "reply" ? [scope] : []));
          const partnerIds = missed.flatMap((scope) =>
            scope.kind === "message" ? [scope.memberId] : [],
          );
          const conversationIds = missed.flatMap((scope) =>
            scope.kind === "agentConversation" ? [scope.conversationId] : [],
          );
          const teamIds = missed.flatMap((scope) =>
            scope.kind === "circle" ? [scope.teamId] : [],
          );

          const [
            accessiblePosts,
            allowedComments,
            allowedPartners,
            allowedConversations,
            allowedCircles,
          ] = yield* Effect.all(
            [
              accessiblePostIds(postIds, session),
              policy.allowedCommentTyping(comments, session),
              policy.allowedDmPartners(partnerIds, session),
              policy.allowedAgentConversations(conversationIds, session),
              policy.allowedCircles(teamIds, session),
            ],
            { concurrency: "unbounded" },
          );

          const isAllowed = (scope: TypingScope) => {
            switch (scope.kind) {
              case "message":
                return allowedPartners.has(scope.memberId);
              case "post":
                return accessiblePosts.has(scope.postId);
              case "reply":
                return allowedComments.has(scope.commentId);
              case "agentConversation":
                return allowedConversations.has(scope.conversationId);
              case "circle":
                return allowedCircles.has(scope.teamId);
            }
          };

          for (const [scopeKey, scope] of misses) {
            if (isAllowed(scope)) {
              rememberAccess(cache.typingScopeAccessExpiresAt, scopeKey, now);
              allowed.add(scopeKey);
            } else {
              cache.typingScopeAccessExpiresAt.delete(scopeKey);
            }
          }
          return allowed;
        },
      );

      const isTypingScopeAllowed = Effect.fn("realtimeActivityAccessCache.isTypingScopeAllowed")(
        function* (scope: TypingScope, session: CachedActivitySession) {
          const scopeKey = activityScopeKey(scope, session.memberId);
          const allowed = yield* allowedTypingScopes(new Map([[scopeKey, scope]]), session);
          return allowed.has(scopeKey);
        },
      );

      const isAgentConversationAccessible = Effect.fn(
        "realtimeActivityAccessCache.isAgentConversationAccessible",
      )(function* (conversationId: string, session: CachedActivitySession) {
        const cache = cacheFor(session);
        const now = yield* Clock.currentTimeMillis;

        if (hasFreshAccess(cache.agentConversationAccessExpiresAt, conversationId, now)) {
          return true;
        }

        const fresh = yield* policy.allowedAgentConversations([conversationId], session);
        if (!fresh.has(conversationId)) {
          cache.agentConversationAccessExpiresAt.delete(conversationId);
          return false;
        }

        rememberAccess(cache.agentConversationAccessExpiresAt, conversationId, now);
        return true;
      });

      const onlineAccess = Effect.fn("realtimeActivityAccessCache.onlineAccess")(function* (
        session: CachedActivitySession,
      ) {
        const cache = cacheFor(session);
        const now = yield* Clock.currentTimeMillis;

        if (cache.memberPresence !== null && cache.memberPresence.expiresAt > now) {
          return onlineAccessAt(cache.memberPresence, now);
        }

        const member = yield* policy.sessionMemberPresence(session);

        if (Option.isNone(member)) {
          cache.memberPresence = null;
          return "denied" as const;
        }

        const fresh: CachedMemberPresence = {
          expiresAt: now + Duration.toMillis(AUTH_CACHE_TTL),
          override: member.value.presenceOverride,
          until: member.value.presenceOverrideUntil,
        };

        cache.memberPresence = fresh;
        return onlineAccessAt(fresh, now);
      });

      const forgetOnlineAccess = Effect.fn("realtimeActivityAccessCache.forgetOnlineAccess")(
        (session: CachedActivitySession) =>
          Effect.sync(() => {
            const cache = connections.get(session.connectionId);
            if (cache) cache.memberPresence = null;
          }),
      );

      const pruneConnectionAccess = Effect.fn("realtimeActivityAccessCache.pruneConnectionAccess")(
        function* (
          session: CachedActivitySession,
          { agentConversationIds, postIds, typingScopeKeys }: PruneConnectionAccessOptions,
        ) {
          const cache = cacheFor(session);
          const now = yield* Clock.currentTimeMillis;
          pruneAccessCache(cache.postAccessExpiresAt, postIds, now);
          pruneAccessCache(cache.typingScopeAccessExpiresAt, typingScopeKeys, now);
          pruneAccessCache(cache.agentConversationAccessExpiresAt, agentConversationIds, now);
          if (
            cache.memberPresence === null &&
            cache.postAccessExpiresAt.size === 0 &&
            cache.typingScopeAccessExpiresAt.size === 0 &&
            cache.agentConversationAccessExpiresAt.size === 0
          ) {
            connections.delete(session.connectionId);
          }
        },
      );

      const clearConnectionAccess = Effect.fn("realtimeActivityAccessCache.clearConnectionAccess")(
        (session: CachedActivitySession) =>
          Effect.sync(() => connections.delete(session.connectionId)),
      );

      return {
        accessiblePostIds,
        allowedTypingScopes,
        clearConnectionAccess,
        forgetOnlineAccess,
        isAgentConversationAccessible,
        isPostAccessible,
        isTypingScopeAllowed,
        onlineAccess,
        pruneConnectionAccess,
      };
    }),
  },
) {}
