import type { ActivityStreamEvent, TypingScope } from "@reintersect/effect/schema";
import type { Context } from "effect";
import type { ConnectionState } from "./connections";
import { describe, expect, it } from "@effect/vitest";
import { activityScopeKey, WATCHED_ACTIVITY_TYPING_SCOPES_CAP } from "@reintersect/effect/schema";
import { Effect, Layer, Mailbox } from "effect";
import { RealtimeActivityService } from "@/services/realtimeActivity";
import { RealtimeActivityAccessCache } from "@/services/realtimeActivityAccessCache";
import { applyActivityState } from "./activityState";

const ORG_ID = "org1";
const MEMBER_ID = "alice";
const USER_ID = "user-alice";

const postScope = (postId: string): TypingScope => ({ kind: "post", postId });
const messageScope = (memberId: string): TypingScope => ({ kind: "message", memberId });

const makeState: Effect.Effect<ConnectionState> = Effect.gen(function* () {
  const mailbox = yield* Mailbox.make<ActivityStreamEvent>();
  return {
    activeTyping: null,
    connectionId: "connection1",
    lastSentTyping: new Map(),
    lastSentViewing: new Map(),
    mailbox,
    memberId: MEMBER_ID,
    observedPostIds: new Set(),
    orgId: ORG_ID,
    userId: USER_ID,
    viewingPostId: null,
    watchedTypingScopes: new Map(),
  };
});

interface AccessCalls {
  readonly allowedTypingScopeSizes: number[];
  readonly prunedPostIds: string[][];
  readonly prunedTypingScopeKeys: string[][];
}

interface ActivityCalls {
  readonly pulseViewingPostIds: string[];
  readonly stopViewingPostIds: string[];
}

interface MakeTestLayerOptions {
  readonly accessCalls: AccessCalls;
  readonly activityCalls: ActivityCalls;
  readonly allowedPostIds: ReadonlySet<string>;
  readonly allowedTypingScopeKeys: ReadonlySet<string>;
}

const makeTestLayer = ({
  accessCalls,
  activityCalls,
  allowedPostIds,
  allowedTypingScopeKeys,
}: MakeTestLayerOptions) => {
  const accessCacheStub = Layer.succeed(RealtimeActivityAccessCache, {
    accessiblePostIds: (postIds: readonly string[]) =>
      Effect.succeed(new Set(postIds.filter((postId) => allowedPostIds.has(postId)))),
    allowedTypingScopes: (scopes: ReadonlyMap<string, TypingScope>) =>
      Effect.sync(() => {
        accessCalls.allowedTypingScopeSizes.push(scopes.size);
        return new Set(
          [...scopes.keys()].filter((scopeKey) => allowedTypingScopeKeys.has(scopeKey)),
        );
      }),
    clearConnectionAccess: () => Effect.void,
    isPostAccessible: (postId: string) => Effect.succeed(allowedPostIds.has(postId)),
    isTypingScopeAllowed: (scope: TypingScope, state: ConnectionState) =>
      Effect.succeed(allowedTypingScopeKeys.has(activityScopeKey(scope, state.memberId))),
    pruneConnectionAccess: (
      _state: ConnectionState,
      keep: { postIds: ReadonlySet<string>; typingScopeKeys: ReadonlySet<string> },
    ) =>
      Effect.sync(() => {
        accessCalls.prunedPostIds.push([...keep.postIds].sort());
        accessCalls.prunedTypingScopeKeys.push([...keep.typingScopeKeys].sort());
      }),
  } as unknown as Context.Tag.Service<typeof RealtimeActivityAccessCache>);

  const activityStub = Layer.succeed(RealtimeActivityService, {
    pulseTyping: () => Effect.void,
    pulseViewing: ({ postId }: { postId: string }) =>
      Effect.sync(() => {
        activityCalls.pulseViewingPostIds.push(postId);
      }),
    stopTyping: () => Effect.void,
    stopViewing: ({ postId }: { postId: string }) =>
      Effect.sync(() => {
        activityCalls.stopViewingPostIds.push(postId);
      }),
    typingMembers: () => Effect.succeed([]),
    typingSnapshot: () => Effect.succeed([]),
    viewingMembers: () => Effect.succeed([]),
    viewingSnapshot: () => Effect.succeed([]),
  } as unknown as Context.Tag.Service<typeof RealtimeActivityService>);

  return Layer.merge(accessCacheStub, activityStub);
};

describe("applyActivityState", () => {
  it.effect("filters inaccessible desired state and prunes stale cache entries", () =>
    Effect.gen(function* () {
      const allowedObservedPostId = "post-allowed";
      const deniedObservedPostId = "post-denied";
      const deniedViewingPostId = "post-view-denied";
      const allowedScope = postScope(allowedObservedPostId);
      const deniedScope = messageScope("blocked-member");
      const allowedScopeKey = activityScopeKey(allowedScope, MEMBER_ID);
      const deniedScopeKey = activityScopeKey(deniedScope, MEMBER_ID);
      const activeScope = messageScope("active-member");
      const activeScopeKey = activityScopeKey(activeScope, MEMBER_ID);
      const state = yield* makeState;
      state.observedPostIds = new Set(["stale-viewed-post"]);
      state.activeTyping = { scope: activeScope, scopeKey: activeScopeKey };
      state.watchedTypingScopes = new Map([[deniedScopeKey, deniedScope]]);
      state.lastSentTyping.set(deniedScopeKey, ["blocked-member"]);
      state.lastSentViewing.set("stale-viewed-post", ["viewer"]);
      const accessCalls: AccessCalls = {
        allowedTypingScopeSizes: [],
        prunedPostIds: [],
        prunedTypingScopeKeys: [],
      };
      const activityCalls: ActivityCalls = { pulseViewingPostIds: [], stopViewingPostIds: [] };
      let reindexCount = 0;
      let reindexedObservedPostIds: string[] = [];

      yield* applyActivityState(
        {
          observedPostIds: [allowedObservedPostId, deniedObservedPostId],
          viewingPostId: deniedViewingPostId,
          watchedTypingScopes: [allowedScope, deniedScope],
        },
        state,
        {
          reindexConnection: (nextState) =>
            Effect.sync(() => {
              reindexCount += 1;
              reindexedObservedPostIds = [...nextState.observedPostIds];
            }),
        },
      ).pipe(
        Effect.provide(
          makeTestLayer({
            accessCalls,
            activityCalls,
            allowedPostIds: new Set([allowedObservedPostId]),
            allowedTypingScopeKeys: new Set([allowedScopeKey]),
          }),
        ),
      );

      expect([...state.observedPostIds]).toStrictEqual([allowedObservedPostId]);
      expect([...state.watchedTypingScopes.keys()]).toStrictEqual([allowedScopeKey]);
      expect(state.viewingPostId).toBeNull();
      expect(state.lastSentTyping.has(deniedScopeKey)).toBe(false);
      expect(state.lastSentViewing.has("stale-viewed-post")).toBe(false);
      expect(activityCalls.pulseViewingPostIds).toStrictEqual([]);
      expect(activityCalls.stopViewingPostIds).toStrictEqual([]);
      expect(reindexCount).toBe(1);
      expect(reindexedObservedPostIds).toStrictEqual([allowedObservedPostId]);
      expect(accessCalls.prunedPostIds).toStrictEqual([[allowedObservedPostId]]);
      expect(accessCalls.prunedTypingScopeKeys).toStrictEqual([
        [activeScopeKey, allowedScopeKey].sort(),
      ]);
    }),
  );

  it.effect("caps watched typing scopes before authorization", () =>
    Effect.gen(function* () {
      const scopes = Array.from({ length: WATCHED_ACTIVITY_TYPING_SCOPES_CAP + 1 }, (_, index) =>
        postScope(`post-${index}`),
      );
      const overflowScopeKey = activityScopeKey(
        scopes[WATCHED_ACTIVITY_TYPING_SCOPES_CAP],
        MEMBER_ID,
      );
      const allowedScopeKeys = new Set(scopes.map((scope) => activityScopeKey(scope, MEMBER_ID)));
      const accessCalls: AccessCalls = {
        allowedTypingScopeSizes: [],
        prunedPostIds: [],
        prunedTypingScopeKeys: [],
      };
      const activityCalls: ActivityCalls = { pulseViewingPostIds: [], stopViewingPostIds: [] };
      const state = yield* makeState;

      yield* applyActivityState(
        { observedPostIds: [], viewingPostId: null, watchedTypingScopes: scopes },
        state,
        { reindexConnection: () => Effect.void },
      ).pipe(
        Effect.provide(
          makeTestLayer({
            accessCalls,
            activityCalls,
            allowedPostIds: new Set(),
            allowedTypingScopeKeys: allowedScopeKeys,
          }),
        ),
      );

      expect(accessCalls.allowedTypingScopeSizes).toStrictEqual([
        WATCHED_ACTIVITY_TYPING_SCOPES_CAP,
      ]);
      expect(state.watchedTypingScopes.size).toBe(WATCHED_ACTIVITY_TYPING_SCOPES_CAP);
      expect(state.watchedTypingScopes.has(overflowScopeKey)).toBe(false);
    }),
  );

  it.effect("syncs viewing changes after state mutation", () =>
    Effect.gen(function* () {
      const previousPostId = "post-previous";
      const nextPostId = "post-next";
      const state = yield* makeState;
      state.observedPostIds = new Set([previousPostId]);
      state.viewingPostId = previousPostId;
      const accessCalls: AccessCalls = {
        allowedTypingScopeSizes: [],
        prunedPostIds: [],
        prunedTypingScopeKeys: [],
      };
      const activityCalls: ActivityCalls = { pulseViewingPostIds: [], stopViewingPostIds: [] };
      let reindexedViewingPostId: string | null = null;

      yield* applyActivityState(
        { observedPostIds: [], viewingPostId: nextPostId, watchedTypingScopes: [] },
        state,
        {
          reindexConnection: (nextState) =>
            Effect.sync(() => {
              reindexedViewingPostId = nextState.viewingPostId;
            }),
        },
      ).pipe(
        Effect.provide(
          makeTestLayer({
            accessCalls,
            activityCalls,
            allowedPostIds: new Set([nextPostId]),
            allowedTypingScopeKeys: new Set(),
          }),
        ),
      );

      expect(state.viewingPostId).toBe(nextPostId);
      expect(activityCalls.stopViewingPostIds).toStrictEqual([previousPostId]);
      expect(activityCalls.pulseViewingPostIds).toStrictEqual([nextPostId]);
      expect(reindexedViewingPostId).toBe(nextPostId);
      expect(accessCalls.prunedPostIds).toStrictEqual([[nextPostId]]);
      expect(accessCalls.prunedTypingScopeKeys).toStrictEqual([[]]);
    }),
  );
});
