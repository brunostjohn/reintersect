import type { MemberPresenceOverride, TypingScope } from "@reintersect/effect/schema";
import type { Context } from "effect";
import { describe, expect, it } from "@effect/vitest";
import { activityScopeKey } from "@reintersect/effect/schema";
import { Duration, Effect, Layer, Option, TestClock } from "effect";
import { RealtimeActivityAccessPolicy } from "./realtimeActivityAccess";
import { RealtimeActivityAccessCache } from "./realtimeActivityAccessCache";

const session = {
  connectionId: "connection1",
  memberId: "member1",
  orgId: "org1",
  userId: "user1",
};

interface PolicyState {
  activeMember: boolean;
  presenceOverride: MemberPresenceOverride | null;
  presenceOverrideUntil: Date | null;
  readonly allowedAgentConversationIds: Set<string>;
  readonly allowedCircleIds: Set<string>;
  readonly allowedCommentIds: Set<string>;
  readonly allowedPartnerIds: Set<string>;
  readonly allowedPostIds: Set<string>;
}

interface PolicyCalls {
  activeMemberChecks: number;
  readonly circleBatches: string[][];
  readonly commentBatches: Array<Array<{ commentId: string; postId: string }>>;
  readonly partnerBatches: string[][];
  readonly postBatches: string[][];
}

const makePolicyLayer = (state: PolicyState, calls: PolicyCalls) =>
  Layer.succeed(RealtimeActivityAccessPolicy, {
    accessiblePostIds: (postIds: readonly string[]) =>
      Effect.sync(() => {
        calls.postBatches.push([...postIds]);
        return new Set(postIds.filter((postId) => state.allowedPostIds.has(postId)));
      }),
    allowedCommentTyping: (pairs: readonly { commentId: string; postId: string }[]) =>
      Effect.sync(() => {
        calls.commentBatches.push(pairs.map(({ commentId, postId }) => ({ commentId, postId })));
        return new Set(
          pairs
            .filter(({ commentId }) => state.allowedCommentIds.has(commentId))
            .map(({ commentId }) => commentId),
        );
      }),
    allowedDmPartners: (partnerMemberIds: readonly string[]) =>
      Effect.sync(() => {
        calls.partnerBatches.push([...partnerMemberIds]);
        return new Set(
          partnerMemberIds.filter((memberId) => state.allowedPartnerIds.has(memberId)),
        );
      }),
    allowedAgentConversations: (conversationIds: readonly string[]) =>
      Effect.sync(
        () =>
          new Set(
            conversationIds.filter((conversationId) =>
              state.allowedAgentConversationIds.has(conversationId),
            ),
          ),
      ),
    sessionMemberPresence: () =>
      Effect.sync(() => {
        calls.activeMemberChecks += 1;
        return state.activeMember
          ? Option.some({
              presenceOverride: state.presenceOverride,
              presenceOverrideUntil: state.presenceOverrideUntil,
            })
          : Option.none();
      }),
    allowedCircles: (teamIds: readonly string[]) =>
      Effect.sync(() => {
        if (teamIds.length > 0) calls.circleBatches.push([...teamIds]);
        return new Set(teamIds.filter((teamId) => state.allowedCircleIds.has(teamId)));
      }),
  } as unknown as Context.Tag.Service<typeof RealtimeActivityAccessPolicy>);

const makeTestLayer = (state: PolicyState, calls: PolicyCalls) =>
  RealtimeActivityAccessCache.DefaultWithoutDependencies.pipe(
    Layer.provide(makePolicyLayer(state, calls)),
  );

const makeState = (allowedPostIds: string[] = []): PolicyState => ({
  activeMember: true,
  presenceOverride: null,
  presenceOverrideUntil: null,
  allowedAgentConversationIds: new Set(),
  allowedCircleIds: new Set(),
  allowedCommentIds: new Set(),
  allowedPartnerIds: new Set(),
  allowedPostIds: new Set(allowedPostIds),
});

const makeCalls = (): PolicyCalls => ({
  activeMemberChecks: 0,
  circleBatches: [],
  commentBatches: [],
  partnerBatches: [],
  postBatches: [],
});

describe("RealtimeActivityAccessCache", () => {
  it.effect("hits policy on first post lookup and cache on the second", () => {
    const policyState = makeState(["post1"]);
    const calls = makeCalls();

    return Effect.gen(function* () {
      const cache = yield* RealtimeActivityAccessCache;

      expect(yield* cache.accessiblePostIds(["post1"], session)).toStrictEqual(new Set(["post1"]));
      expect(yield* cache.accessiblePostIds(["post1"], session)).toStrictEqual(new Set(["post1"]));

      expect(calls.postBatches).toStrictEqual([["post1"]]);
    }).pipe(Effect.provide(makeTestLayer(policyState, calls)));
  });

  it.effect("expires cached post access after the ttl", () => {
    const policyState = makeState(["post1"]);
    const calls = makeCalls();

    return Effect.gen(function* () {
      const cache = yield* RealtimeActivityAccessCache;

      expect(yield* cache.isPostAccessible("post1", session)).toBe(true);
      yield* TestClock.adjust(Duration.millis(30_001));
      expect(yield* cache.isPostAccessible("post1", session)).toBe(true);

      expect(calls.postBatches).toStrictEqual([["post1"], ["post1"]]);
    }).pipe(Effect.provide(makeTestLayer(policyState, calls)));
  });

  it.effect("does not cache denied misses as allowed", () => {
    const policyState = makeState();
    const calls = makeCalls();

    return Effect.gen(function* () {
      const cache = yield* RealtimeActivityAccessCache;

      expect(yield* cache.isPostAccessible("post1", session)).toBe(false);
      policyState.allowedPostIds.add("post1");
      expect(yield* cache.isPostAccessible("post1", session)).toBe(true);

      expect(calls.postBatches).toStrictEqual([["post1"], ["post1"]]);
    }).pipe(Effect.provide(makeTestLayer(policyState, calls)));
  });

  it.effect("prunes unkept post access and forces a later policy call", () => {
    const policyState = makeState(["post1", "post2"]);
    const calls = makeCalls();

    return Effect.gen(function* () {
      const cache = yield* RealtimeActivityAccessCache;

      expect(yield* cache.accessiblePostIds(["post1", "post2"], session)).toStrictEqual(
        new Set(["post1", "post2"]),
      );
      yield* cache.pruneConnectionAccess(session, {
        agentConversationIds: new Set(),
        postIds: new Set(["post1"]),
        typingScopeKeys: new Set(),
      });
      expect(yield* cache.accessiblePostIds(["post1", "post2"], session)).toStrictEqual(
        new Set(["post1", "post2"]),
      );

      expect(calls.postBatches).toStrictEqual([["post1", "post2"], ["post2"]]);
    }).pipe(Effect.provide(makeTestLayer(policyState, calls)));
  });

  it.effect("clears a connection cache", () => {
    const policyState = makeState(["post1"]);
    const calls = makeCalls();

    return Effect.gen(function* () {
      const cache = yield* RealtimeActivityAccessCache;

      expect(yield* cache.isPostAccessible("post1", session)).toBe(true);
      yield* cache.clearConnectionAccess(session);
      expect(yield* cache.isPostAccessible("post1", session)).toBe(true);

      expect(calls.postBatches).toStrictEqual([["post1"], ["post1"]]);
    }).pipe(Effect.provide(makeTestLayer(policyState, calls)));
  });

  it.effect("batches typing scope misses by post, reply, and message policy method", () => {
    const policyState = makeState(["post1"]);
    policyState.allowedCommentIds.add("comment1");
    policyState.allowedPartnerIds.add("partner1");
    const calls = makeCalls();
    const scopes: TypingScope[] = [
      { kind: "post", postId: "post1" },
      { kind: "reply", postId: "post2", commentId: "comment1" },
      { kind: "message", memberId: "partner1" },
    ];
    const scopeMap = new Map(
      scopes.map((scope) => [activityScopeKey(scope, session.memberId), scope]),
    );

    return Effect.gen(function* () {
      const cache = yield* RealtimeActivityAccessCache;

      expect(yield* cache.allowedTypingScopes(scopeMap, session)).toStrictEqual(
        new Set(scopeMap.keys()),
      );

      expect(calls.postBatches).toStrictEqual([["post1"]]);
      expect(calls.commentBatches).toStrictEqual([[{ commentId: "comment1", postId: "post2" }]]);
      expect(calls.partnerBatches).toStrictEqual([["partner1"]]);
    }).pipe(Effect.provide(makeTestLayer(policyState, calls)));
  });

  it.effect("allows circle chat typing only in circles the member belongs to", () => {
    const policyState = makeState();
    policyState.allowedCircleIds.add("team1");
    const calls = makeCalls();

    return Effect.gen(function* () {
      const cache = yield* RealtimeActivityAccessCache;

      expect(yield* cache.isTypingScopeAllowed({ kind: "circle", teamId: "team1" }, session)).toBe(
        true,
      );
      expect(yield* cache.isTypingScopeAllowed({ kind: "circle", teamId: "team2" }, session)).toBe(
        false,
      );
      expect(yield* cache.isTypingScopeAllowed({ kind: "circle", teamId: "team1" }, session)).toBe(
        true,
      );

      expect(calls.circleBatches).toStrictEqual([["team1"], ["team2"]]);
    }).pipe(Effect.provide(makeTestLayer(policyState, calls)));
  });

  it.effect("caches an active member for the ttl and re-checks after it", () => {
    const policyState = makeState();
    const calls = makeCalls();

    return Effect.gen(function* () {
      const cache = yield* RealtimeActivityAccessCache;

      expect(yield* cache.onlineAccess(session)).toBe("visible");
      expect(yield* cache.onlineAccess(session)).toBe("visible");
      expect(calls.activeMemberChecks).toBe(1);

      policyState.activeMember = false;
      yield* TestClock.adjust(Duration.millis(30_001));
      expect(yield* cache.onlineAccess(session)).toBe("denied");
      expect(yield* cache.onlineAccess(session)).toBe("denied");
      expect(calls.activeMemberChecks).toBe(3);
    }).pipe(Effect.provide(makeTestLayer(policyState, calls)));
  });

  it.effect("hides a member who appears offline and shows them once the choice ends", () => {
    const policyState = makeState();
    const calls = makeCalls();

    return Effect.gen(function* () {
      const cache = yield* RealtimeActivityAccessCache;

      policyState.presenceOverride = "invisible";
      policyState.presenceOverrideUntil = new Date(10_000);

      expect(yield* cache.onlineAccess(session)).toBe("hidden");

      yield* TestClock.adjust(Duration.millis(10_000));

      expect(yield* cache.onlineAccess(session)).toBe("visible");
      expect(calls.activeMemberChecks).toBe(1);
    }).pipe(Effect.provide(makeTestLayer(policyState, calls)));
  });

  it.effect("keeps other overrides visible", () => {
    const policyState = makeState();
    const calls = makeCalls();

    return Effect.gen(function* () {
      const cache = yield* RealtimeActivityAccessCache;

      policyState.presenceOverride = "dnd";

      expect(yield* cache.onlineAccess(session)).toBe("visible");
    }).pipe(Effect.provide(makeTestLayer(policyState, calls)));
  });

  it.effect("rereads the member once a status change makes it forget", () => {
    const policyState = makeState();
    const calls = makeCalls();

    return Effect.gen(function* () {
      const cache = yield* RealtimeActivityAccessCache;

      expect(yield* cache.onlineAccess(session)).toBe("visible");

      policyState.presenceOverride = "invisible";

      expect(yield* cache.onlineAccess(session)).toBe("visible");

      yield* cache.forgetOnlineAccess(session);

      expect(yield* cache.onlineAccess(session)).toBe("hidden");
      expect(calls.activeMemberChecks).toBe(2);
    }).pipe(Effect.provide(makeTestLayer(policyState, calls)));
  });
});
