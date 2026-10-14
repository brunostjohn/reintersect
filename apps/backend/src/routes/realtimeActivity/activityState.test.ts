import type { ActivityState, ActivityStreamEvent, TypingScope } from "@reintersect/effect/schema";
import type { Context } from "effect";
import type { ConnectionState } from "./connections";
import { describe, expect, it } from "@effect/vitest";
import { activityScopeKey, WATCHED_ACTIVITY_TYPING_SCOPES_CAP } from "@reintersect/effect/schema";
import { RecentActivityTest, RecentActivityTestLayer } from "@reintersect/effect/test";
import { Duration, Effect, Exit, Layer, Mailbox, Option, Schema } from "effect";
import { RealtimeActivityService } from "#services/realtimeActivity";
import { RealtimeActivityAccessCache } from "#services/realtimeActivityAccessCache";
import { applyActivityState } from "./activityState";

class ActivityStateTestError extends Schema.TaggedError<ActivityStateTestError>()(
  "ActivityStateTestError",
  {
    message: Schema.String,
  },
) {}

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
    focused: false,
    lastSentTyping: new Map(),
    lastSentOnline: null,
    lastSentViewing: new Map(),
    online: false,
    idle: false,
    invisible: false,
    mailbox,
    memberId: MEMBER_ID,
    observedPostIds: new Set(),
    orgId: ORG_ID,
    userId: USER_ID,
    viewingPostId: null,
    viewingDmMemberId: null,
    viewingAgentConversationId: null,
    lastRecordedViewingPostId: null,
    lastRecordedDmMemberId: null,
    lastRecordedAgentConversationId: null,
    lastRecordedCircleView: null,
    viewingChatTeamId: null,
    watchedTypingScopes: new Map(),
  };
});

interface AccessCalls {
  readonly allowedTypingScopeSizes: number[];
  readonly prunedPostIds: string[][];
  readonly prunedTypingScopeKeys: string[][];
}

interface ActivityCalls {
  readonly onlineSignals: string[];
  pulseFocusedCount: number;
  readonly pulseViewingChatTeamIds: string[];
  readonly pulseViewingDmMemberIds: string[];
  readonly pulseViewingPostIds: string[];
  stopFocusedCount: number;
  readonly stopViewingChatTeamIds: string[];
  readonly stopViewingDmMemberIds: string[];
  readonly stopViewingPostIds: string[];
}

const makeActivityCalls = (): ActivityCalls => ({
  onlineSignals: [],
  pulseFocusedCount: 0,
  pulseViewingChatTeamIds: [],
  pulseViewingDmMemberIds: [],
  pulseViewingPostIds: [],
  stopFocusedCount: 0,
  stopViewingChatTeamIds: [],
  stopViewingDmMemberIds: [],
  stopViewingPostIds: [],
});

interface MakeTestLayerOptions {
  readonly accessCalls: AccessCalls;
  readonly activityCalls: ActivityCalls;
  readonly allowedPostIds: ReadonlySet<string>;
  readonly allowedTypingScopeKeys: ReadonlySet<string>;
  readonly failAccessiblePostIds?: boolean;
  readonly failStopFocused?: boolean;
  readonly failStopViewingDm?: boolean;
  readonly inactiveMember?: boolean;
  readonly hiddenMember?: boolean;
}

const makeTestLayer = ({
  accessCalls,
  activityCalls,
  allowedPostIds,
  allowedTypingScopeKeys,
  failAccessiblePostIds = false,
  failStopFocused = false,
  failStopViewingDm = false,
  inactiveMember = false,
  hiddenMember = false,
}: MakeTestLayerOptions) => {
  const accessCacheStub = Layer.succeed(RealtimeActivityAccessCache, {
    accessiblePostIds: (postIds: readonly string[]) =>
      failAccessiblePostIds
        ? Effect.fail(new ActivityStateTestError({ message: "post access lookup failed" }))
        : Effect.succeed(new Set(postIds.filter((postId) => allowedPostIds.has(postId)))),
    allowedTypingScopes: (scopes: ReadonlyMap<string, TypingScope>) =>
      Effect.sync(() => {
        accessCalls.allowedTypingScopeSizes.push(scopes.size);
        return new Set(
          [...scopes.keys()].filter((scopeKey) => allowedTypingScopeKeys.has(scopeKey)),
        );
      }),
    clearConnectionAccess: () => Effect.void,
    onlineAccess: () => {
      if (inactiveMember) return Effect.succeed("denied");
      return Effect.succeed(hiddenMember ? "hidden" : "visible");
    },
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
    hideOnline: () =>
      Effect.sync(() => {
        activityCalls.onlineSignals.push("hide");
      }),
    onlinePresence: () => Effect.succeed({ memberIds: [MEMBER_ID, "bob"], idleMemberIds: ["bob"] }),
    pulseOnline: ({ idle }: { idle: boolean }) =>
      Effect.sync(() => {
        activityCalls.onlineSignals.push(idle ? "pulse idle" : "pulse");
      }),
    releaseOnline: () =>
      Effect.sync(() => {
        activityCalls.onlineSignals.push("release");
      }),
    pulseFocused: () =>
      Effect.sync(() => {
        activityCalls.pulseFocusedCount += 1;
      }),
    pulseCircleChatViewing: ({ teamId }: { teamId: string }) =>
      Effect.sync(() => {
        activityCalls.pulseViewingChatTeamIds.push(teamId);
      }),
    pulseMessageViewing: ({ memberId }: { memberId: string }) =>
      Effect.sync(() => {
        activityCalls.pulseViewingDmMemberIds.push(memberId);
      }),
    pulseTyping: () => Effect.void,
    pulseViewing: ({ postId }: { postId: string }) =>
      Effect.sync(() => {
        activityCalls.pulseViewingPostIds.push(postId);
      }),
    stopFocused: () =>
      failStopFocused
        ? Effect.fail(new ActivityStateTestError({ message: "focus stop failed" }))
        : Effect.sync(() => {
            activityCalls.stopFocusedCount += 1;
          }),
    stopTyping: () => Effect.void,
    stopCircleChatViewing: ({ teamId }: { teamId: string }) =>
      Effect.sync(() => {
        activityCalls.stopViewingChatTeamIds.push(teamId);
      }),
    stopMessageViewing: ({ memberId }: { memberId: string }) =>
      failStopViewingDm
        ? Effect.fail(new ActivityStateTestError({ message: "DM viewing stop failed" }))
        : Effect.sync(() => {
            activityCalls.stopViewingDmMemberIds.push(memberId);
          }),
    stopViewing: ({ postId }: { postId: string }) =>
      Effect.sync(() => {
        activityCalls.stopViewingPostIds.push(postId);
      }),
    typingMembers: () => Effect.succeed([]),
    typingSnapshot: () => Effect.succeed([]),
    viewingMembers: () => Effect.succeed([]),
    viewingSnapshot: () => Effect.succeed([]),
  } as unknown as Context.Tag.Service<typeof RealtimeActivityService>);

  return Layer.mergeAll(accessCacheStub, activityStub, RecentActivityTestLayer);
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
      const activityCalls = makeActivityCalls();
      let reindexCount = 0;
      let reindexedObservedPostIds: string[] = [];

      yield* applyActivityState(
        {
          focused: false,
          observedPostIds: [allowedObservedPostId, deniedObservedPostId],
          viewingPostId: deniedViewingPostId,
          viewingDmMemberId: null,
          viewingAgentConversationId: null,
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
      const activityCalls = makeActivityCalls();
      const state = yield* makeState;

      yield* applyActivityState(
        {
          focused: false,
          observedPostIds: [],
          viewingPostId: null,
          viewingDmMemberId: null,
          viewingAgentConversationId: null,
          watchedTypingScopes: scopes,
        },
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
      const activityCalls = makeActivityCalls();
      let reindexedViewingPostId: string | null = null;

      yield* applyActivityState(
        {
          focused: false,
          observedPostIds: [],
          viewingPostId: nextPostId,
          viewingDmMemberId: null,
          viewingAgentConversationId: null,
          watchedTypingScopes: [],
        },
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

  it.effect("syncs focused presence and keeps it connection scoped", () =>
    Effect.gen(function* () {
      const state = yield* makeState;
      const accessCalls: AccessCalls = {
        allowedTypingScopeSizes: [],
        prunedPostIds: [],
        prunedTypingScopeKeys: [],
      };
      const activityCalls = makeActivityCalls();
      const layer = makeTestLayer({
        accessCalls,
        activityCalls,
        allowedPostIds: new Set(),
        allowedTypingScopeKeys: new Set(),
      });

      yield* applyActivityState(
        {
          focused: true,
          observedPostIds: [],
          viewingPostId: null,
          viewingDmMemberId: null,
          viewingAgentConversationId: null,
          watchedTypingScopes: [],
        },
        state,
        { reindexConnection: () => Effect.void },
      ).pipe(Effect.provide(layer));

      expect(state.focused).toBe(true);
      expect(activityCalls.pulseFocusedCount).toBe(1);

      yield* applyActivityState(
        {
          focused: false,
          observedPostIds: [],
          viewingPostId: null,
          viewingDmMemberId: null,
          viewingAgentConversationId: null,
          watchedTypingScopes: [],
        },
        state,
        { reindexConnection: () => Effect.void },
      ).pipe(Effect.provide(layer));

      expect(state.focused).toBe(false);
      expect(activityCalls.stopFocusedCount).toBe(1);
    }),
  );

  it.effect("authorizes, retains, and clears DM viewing presence", () =>
    Effect.gen(function* () {
      const partnerId = "bob";
      const partnerScopeKey = activityScopeKey(messageScope(partnerId), MEMBER_ID);
      const state = yield* makeState;
      const accessCalls: AccessCalls = {
        allowedTypingScopeSizes: [],
        prunedPostIds: [],
        prunedTypingScopeKeys: [],
      };
      const activityCalls = makeActivityCalls();
      const layer = makeTestLayer({
        accessCalls,
        activityCalls,
        allowedPostIds: new Set(),
        allowedTypingScopeKeys: new Set([partnerScopeKey]),
      });

      yield* applyActivityState(
        {
          focused: true,
          observedPostIds: [],
          viewingPostId: null,
          viewingDmMemberId: partnerId,
          viewingAgentConversationId: null,
          watchedTypingScopes: [],
        },
        state,
        { reindexConnection: () => Effect.void },
      ).pipe(Effect.provide(layer));

      expect(state.viewingDmMemberId).toBe(partnerId);
      expect(activityCalls.pulseViewingDmMemberIds).toStrictEqual([partnerId]);
      expect(accessCalls.prunedTypingScopeKeys).toStrictEqual([[partnerScopeKey]]);

      yield* applyActivityState(
        {
          focused: true,
          observedPostIds: [],
          viewingPostId: null,
          viewingDmMemberId: null,
          viewingAgentConversationId: null,
          watchedTypingScopes: [],
        },
        state,
        { reindexConnection: () => Effect.void },
      ).pipe(Effect.provide(layer));

      expect(state.viewingDmMemberId).toBeNull();
      expect(activityCalls.stopViewingDmMemberIds).toStrictEqual([partnerId]);
    }),
  );

  it.effect("does not retain a left DM when Redis cleanup fails", () =>
    Effect.gen(function* () {
      const state = yield* makeState;
      state.viewingDmMemberId = "bob";
      const activityCalls = makeActivityCalls();
      const exit = yield* applyActivityState(
        {
          focused: true,
          observedPostIds: [],
          viewingPostId: null,
          viewingDmMemberId: null,
          viewingAgentConversationId: null,
          watchedTypingScopes: [],
        },
        state,
        { reindexConnection: () => Effect.void },
      ).pipe(
        Effect.provide(
          makeTestLayer({
            accessCalls: {
              allowedTypingScopeSizes: [],
              prunedPostIds: [],
              prunedTypingScopeKeys: [],
            },
            activityCalls,
            allowedPostIds: new Set(),
            allowedTypingScopeKeys: new Set(),
            failStopViewingDm: true,
          }),
        ),
        Effect.exit,
      );

      expect(Exit.isFailure(exit)).toBe(true);
      expect(state.viewingDmMemberId).toBeNull();
    }),
  );

  it.effect("clears the old DM before switching cleanup fails", () =>
    Effect.gen(function* () {
      const nextMemberId = "carol";
      const state = yield* makeState;
      state.viewingDmMemberId = "bob";
      const activityCalls = makeActivityCalls();
      const exit = yield* applyActivityState(
        {
          focused: true,
          observedPostIds: [],
          viewingPostId: null,
          viewingDmMemberId: nextMemberId,
          viewingAgentConversationId: null,
          watchedTypingScopes: [],
        },
        state,
        { reindexConnection: () => Effect.void },
      ).pipe(
        Effect.provide(
          makeTestLayer({
            accessCalls: {
              allowedTypingScopeSizes: [],
              prunedPostIds: [],
              prunedTypingScopeKeys: [],
            },
            activityCalls,
            allowedPostIds: new Set(),
            allowedTypingScopeKeys: new Set([
              activityScopeKey(messageScope(nextMemberId), MEMBER_ID),
            ]),
            failStopViewingDm: true,
          }),
        ),
        Effect.exit,
      );

      expect(Exit.isFailure(exit)).toBe(true);
      expect(state.viewingDmMemberId).toBeNull();
      expect(activityCalls.pulseViewingDmMemberIds).toStrictEqual([]);
    }),
  );

  it.effect("does not retain focused state when Redis cleanup fails", () =>
    Effect.gen(function* () {
      const state = yield* makeState;
      state.focused = true;
      state.viewingDmMemberId = "bob";
      const exit = yield* applyActivityState(
        {
          focused: false,
          observedPostIds: [],
          viewingPostId: null,
          viewingDmMemberId: null,
          viewingAgentConversationId: null,
          watchedTypingScopes: [],
        },
        state,
        { reindexConnection: () => Effect.void },
      ).pipe(
        Effect.provide(
          makeTestLayer({
            accessCalls: {
              allowedTypingScopeSizes: [],
              prunedPostIds: [],
              prunedTypingScopeKeys: [],
            },
            activityCalls: makeActivityCalls(),
            allowedPostIds: new Set(),
            allowedTypingScopeKeys: new Set(),
            failStopFocused: true,
          }),
        ),
        Effect.exit,
      );

      expect(Exit.isFailure(exit)).toBe(true);
      expect(state.focused).toBe(false);
      expect(state.viewingDmMemberId).toBeNull();
    }),
  );

  it.effect("ignores a DM viewing claim from an unfocused client", () =>
    Effect.gen(function* () {
      const state = yield* makeState;
      const partnerId = "bob";
      const activityCalls = makeActivityCalls();

      yield* applyActivityState(
        {
          focused: false,
          observedPostIds: [],
          viewingPostId: null,
          viewingDmMemberId: partnerId,
          viewingAgentConversationId: null,
          watchedTypingScopes: [],
        },
        state,
        { reindexConnection: () => Effect.void },
      ).pipe(
        Effect.provide(
          makeTestLayer({
            accessCalls: {
              allowedTypingScopeSizes: [],
              prunedPostIds: [],
              prunedTypingScopeKeys: [],
            },
            activityCalls,
            allowedPostIds: new Set(),
            allowedTypingScopeKeys: new Set([activityScopeKey(messageScope(partnerId), MEMBER_ID)]),
          }),
        ),
      );

      expect(state.focused).toBe(false);
      expect(state.viewingDmMemberId).toBeNull();
      expect(activityCalls.pulseViewingDmMemberIds).toStrictEqual([]);
    }),
  );

  it.effect("clears heartbeat-owned state before unrelated access lookup fails", () =>
    Effect.gen(function* () {
      const state = yield* makeState;
      state.focused = true;
      state.viewingDmMemberId = "bob";
      const activityCalls = makeActivityCalls();
      const exit = yield* applyActivityState(
        {
          focused: false,
          observedPostIds: ["post-with-failing-access"],
          viewingPostId: null,
          viewingDmMemberId: null,
          viewingAgentConversationId: null,
          watchedTypingScopes: [],
        },
        state,
        { reindexConnection: () => Effect.void },
      ).pipe(
        Effect.provide(
          makeTestLayer({
            accessCalls: {
              allowedTypingScopeSizes: [],
              prunedPostIds: [],
              prunedTypingScopeKeys: [],
            },
            activityCalls,
            allowedPostIds: new Set(),
            allowedTypingScopeKeys: new Set(),
            failAccessiblePostIds: true,
          }),
        ),
        Effect.exit,
      );

      expect(Exit.isFailure(exit)).toBe(true);
      expect(state.focused).toBe(false);
      expect(state.viewingDmMemberId).toBeNull();
      expect(activityCalls.stopFocusedCount).toBe(1);
      expect(activityCalls.stopViewingDmMemberIds).toStrictEqual(["bob"]);
    }),
  );

  it.effect("rejects self, foreign, and deactivated DM viewing targets", () =>
    Effect.gen(function* () {
      const state = yield* makeState;
      const accessCalls: AccessCalls = {
        allowedTypingScopeSizes: [],
        prunedPostIds: [],
        prunedTypingScopeKeys: [],
      };
      const activityCalls = makeActivityCalls();
      const layer = makeTestLayer({
        accessCalls,
        activityCalls,
        allowedPostIds: new Set(),
        allowedTypingScopeKeys: new Set(),
      });

      yield* Effect.forEach(
        [MEMBER_ID, "foreign-member", "deactivated-member"],
        (viewingDmMemberId) =>
          applyActivityState(
            {
              focused: true,
              observedPostIds: [],
              viewingPostId: null,
              viewingDmMemberId,
              viewingAgentConversationId: null,
              watchedTypingScopes: [],
            },
            state,
            { reindexConnection: () => Effect.void },
          ).pipe(Effect.provide(layer)),
        { discard: true },
      );

      expect(state.viewingDmMemberId).toBeNull();
      expect(activityCalls.pulseViewingDmMemberIds).toStrictEqual([]);
      expect(activityCalls.stopViewingDmMemberIds).toStrictEqual([]);
    }),
  );
  it.effect("records a viewed post once across blur and refocus", () => {
    const layer = makeTestLayer({
      accessCalls: { allowedTypingScopeSizes: [], prunedPostIds: [], prunedTypingScopeKeys: [] },
      activityCalls: makeActivityCalls(),
      allowedPostIds: new Set(["post-a", "post-b"]),
      allowedTypingScopeKeys: new Set(),
    });

    return Effect.gen(function* () {
      const state = yield* makeState;
      const recentActivity = yield* RecentActivityTest;
      const view = (viewingPostId: string | null) =>
        applyActivityState(
          {
            focused: true,
            observedPostIds: [],
            viewingPostId,
            viewingDmMemberId: null,
            viewingAgentConversationId: null,
            watchedTypingScopes: [],
          },
          state,
          { reindexConnection: () => Effect.void },
        );

      yield* view("post-a");
      yield* view(null);
      yield* view("post-a");
      yield* view("post-b");
      yield* view("post-a");

      const recorded = yield* recentActivity.getRecorded;

      expect(recorded.map(({ entry }) => entry)).toMatchObject([
        { kind: "postViewed", postId: "post-a" },
        { kind: "postViewed", postId: "post-b" },
        { kind: "postViewed", postId: "post-a" },
      ]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("records a viewed DM once across a focus flap and never for a denied one", () => {
    const partnerId = "bob";
    const layer = makeTestLayer({
      accessCalls: { allowedTypingScopeSizes: [], prunedPostIds: [], prunedTypingScopeKeys: [] },
      activityCalls: makeActivityCalls(),
      allowedPostIds: new Set(),
      allowedTypingScopeKeys: new Set([activityScopeKey(messageScope(partnerId), MEMBER_ID)]),
    });

    return Effect.gen(function* () {
      const state = yield* makeState;
      const recentActivity = yield* RecentActivityTest;
      const view = (focused: boolean, viewingDmMemberId: string | null) =>
        applyActivityState(
          {
            focused,
            observedPostIds: [],
            viewingPostId: null,
            viewingDmMemberId,
            viewingAgentConversationId: null,
            watchedTypingScopes: [],
          },
          state,
          { reindexConnection: () => Effect.void },
        );

      yield* view(true, partnerId);
      yield* view(false, partnerId);
      yield* view(true, partnerId);
      yield* view(true, "stranger");

      const recorded = yield* recentActivity.getRecorded;

      expect(recorded.map(({ entry }) => entry)).toMatchObject([
        { kind: "dmViewed", memberId: partnerId },
      ]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("records a viewed circle view and never one in a circle the member cannot see", () => {
    const accessCalls: AccessCalls = {
      allowedTypingScopeSizes: [],
      prunedPostIds: [],
      prunedTypingScopeKeys: [],
    };
    const circleKey = activityScopeKey({ kind: "circle", teamId: "team-1" }, MEMBER_ID);
    const layer = makeTestLayer({
      accessCalls,
      activityCalls: makeActivityCalls(),
      allowedPostIds: new Set(),
      allowedTypingScopeKeys: new Set([circleKey]),
    });

    return Effect.gen(function* () {
      const state = yield* makeState;
      const recentActivity = yield* RecentActivityTest;
      const view = (viewingCircle: ActivityState["viewingCircle"]) =>
        applyActivityState(
          {
            focused: true,
            observedPostIds: [],
            viewingPostId: null,
            viewingDmMemberId: null,
            viewingAgentConversationId: null,
            viewingCircle,
            watchedTypingScopes: [],
          },
          state,
          { reindexConnection: () => Effect.void },
        );

      yield* view({ teamId: "team-1", view: "board" });
      expect(accessCalls.prunedTypingScopeKeys.at(-1)).toStrictEqual([circleKey]);

      yield* view(null);
      yield* view({ teamId: "team-1", view: "board" });
      yield* view({ teamId: "team-secret", view: "chat" });
      expect(accessCalls.prunedTypingScopeKeys.at(-1)).toStrictEqual([]);

      yield* view(undefined);
      yield* view({ teamId: "team-1", view: "files" });

      const recorded = yield* recentActivity.getRecorded;

      expect(recorded.map(({ entry }) => entry)).toMatchObject([
        { kind: "circleViewed", teamId: "team-1", view: "board" },
        { kind: "circleViewed", teamId: "team-1", view: "files" },
      ]);
      expect(state.lastRecordedCircleView).toBe("team-1:files");
    }).pipe(Effect.provide(layer));
  });

  it.effect(
    "holds circle chat viewing only while a focused tab has that circle's chat open",
    () => {
      const activityCalls = makeActivityCalls();
      const layer = makeTestLayer({
        accessCalls: { allowedTypingScopeSizes: [], prunedPostIds: [], prunedTypingScopeKeys: [] },
        activityCalls,
        allowedPostIds: new Set(),
        allowedTypingScopeKeys: new Set([
          activityScopeKey({ kind: "circle", teamId: "team-1" }, MEMBER_ID),
          activityScopeKey({ kind: "circle", teamId: "team-2" }, MEMBER_ID),
        ]),
      });

      return Effect.gen(function* () {
        const state = yield* makeState;
        const view = (focused: boolean, viewingCircle: ActivityState["viewingCircle"]) =>
          applyActivityState(
            {
              focused,
              observedPostIds: [],
              viewingPostId: null,
              viewingDmMemberId: null,
              viewingAgentConversationId: null,
              viewingCircle,
              watchedTypingScopes: [],
            },
            state,
            { reindexConnection: () => Effect.void },
          );

        yield* view(true, { teamId: "team-1", view: "board" });
        yield* view(false, { teamId: "team-1", view: "chat" });
        yield* view(true, { teamId: "team-secret", view: "chat" });
        expect(state.viewingChatTeamId).toBeNull();
        expect(activityCalls.pulseViewingChatTeamIds).toStrictEqual([]);

        yield* view(true, { teamId: "team-1", view: "chat" });
        expect(state.viewingChatTeamId).toBe("team-1");
        expect(activityCalls.pulseViewingChatTeamIds).toStrictEqual(["team-1"]);

        yield* view(true, { teamId: "team-2", view: "chat" });
        expect(state.viewingChatTeamId).toBe("team-2");
        expect(activityCalls.stopViewingChatTeamIds).toStrictEqual(["team-1"]);

        yield* view(true, { teamId: "team-2", view: "files" });
        expect(state.viewingChatTeamId).toBeNull();
        expect(activityCalls.stopViewingChatTeamIds).toStrictEqual(["team-1", "team-2"]);

        yield* view(true, { teamId: "team-2", view: "chat" });
        yield* view(false, { teamId: "team-2", view: "chat" });
        expect(state.viewingChatTeamId).toBeNull();
        expect(activityCalls.pulseViewingChatTeamIds).toStrictEqual(["team-1", "team-2", "team-2"]);
        expect(activityCalls.stopViewingChatTeamIds).toStrictEqual(["team-1", "team-2", "team-2"]);
      }).pipe(Effect.provide(layer));
    },
  );

  const onlineState = (online: boolean, idle = false) => ({
    focused: false,
    observedPostIds: [],
    viewingPostId: null,
    viewingDmMemberId: null,
    viewingAgentConversationId: null,
    watchedTypingScopes: [],
    online,
    idle,
  });

  const emptyAccessCalls = (): AccessCalls => ({
    allowedTypingScopeSizes: [],
    prunedPostIds: [],
    prunedTypingScopeKeys: [],
  });

  it.effect("goes online once, sends a snapshot, and releases when the client goes away", () =>
    Effect.gen(function* () {
      const state = yield* makeState;
      const activityCalls = makeActivityCalls();
      const reindexedOnline: boolean[] = [];
      const options = {
        reindexConnection: (reindexed: ConnectionState) =>
          Effect.sync(() => {
            reindexedOnline.push(reindexed.online);
          }),
      };
      const layer = makeTestLayer({
        accessCalls: emptyAccessCalls(),
        activityCalls,
        allowedPostIds: new Set(),
        allowedTypingScopeKeys: new Set(),
      });

      yield* applyActivityState(onlineState(true), state, options).pipe(Effect.provide(layer));
      yield* applyActivityState(onlineState(true), state, options).pipe(Effect.provide(layer));

      expect(state.online).toBe(true);
      expect(activityCalls.onlineSignals).toStrictEqual(["pulse"]);
      expect(yield* state.mailbox.take).toStrictEqual({
        kind: "onlineSnapshot",
        memberIds: [MEMBER_ID, "bob"],
        idleMemberIds: ["bob"],
      });

      yield* applyActivityState(onlineState(false), state, options).pipe(Effect.provide(layer));

      expect(state.online).toBe(false);
      expect(activityCalls.onlineSignals).toStrictEqual(["pulse", "release"]);
      expect(reindexedOnline).toStrictEqual([true, true, false]);
    }),
  );

  it.effect("starts over with a full snapshot each time the client comes back online", () =>
    Effect.gen(function* () {
      const state = yield* makeState;
      const options = { reindexConnection: () => Effect.void };
      const layer = makeTestLayer({
        accessCalls: emptyAccessCalls(),
        activityCalls: makeActivityCalls(),
        allowedPostIds: new Set(),
        allowedTypingScopeKeys: new Set(),
      });

      yield* applyActivityState(onlineState(true), state, options).pipe(Effect.provide(layer));
      yield* state.mailbox.take;
      yield* applyActivityState(onlineState(false), state, options).pipe(Effect.provide(layer));
      yield* applyActivityState(onlineState(true), state, options).pipe(Effect.provide(layer));

      expect(yield* state.mailbox.take).toStrictEqual({
        kind: "onlineSnapshot",
        memberIds: [MEMBER_ID, "bob"],
        idleMemberIds: ["bob"],
      });
    }),
  );

  it.effect("never puts an inactive member online or sends them the org's presence", () =>
    Effect.gen(function* () {
      const state = yield* makeState;
      const activityCalls = makeActivityCalls();
      const reindexedOnline: boolean[] = [];

      yield* applyActivityState(onlineState(true), state, {
        reindexConnection: (reindexed: ConnectionState) =>
          Effect.sync(() => {
            reindexedOnline.push(reindexed.online);
          }),
      }).pipe(
        Effect.provide(
          makeTestLayer({
            accessCalls: emptyAccessCalls(),
            activityCalls,
            allowedPostIds: new Set(),
            allowedTypingScopeKeys: new Set(),
            inactiveMember: true,
          }),
        ),
      );

      expect(state.online).toBe(false);
      expect(activityCalls.onlineSignals).toStrictEqual([]);
      expect(reindexedOnline).toStrictEqual([false]);
      expect(yield* state.mailbox.take.pipe(Effect.timeoutOption(Duration.zero))).toStrictEqual(
        Option.none(),
      );
    }),
  );

  it.effect("releases an online member who has since been deactivated", () =>
    Effect.gen(function* () {
      const state = yield* makeState;
      const activityCalls = makeActivityCalls();
      const options = { reindexConnection: () => Effect.void };
      const makeLayer = (inactiveMember: boolean) =>
        makeTestLayer({
          accessCalls: emptyAccessCalls(),
          activityCalls,
          allowedPostIds: new Set(),
          allowedTypingScopeKeys: new Set(),
          inactiveMember,
        });

      yield* applyActivityState(onlineState(true), state, options).pipe(
        Effect.provide(makeLayer(false)),
      );
      yield* applyActivityState(onlineState(true), state, options).pipe(
        Effect.provide(makeLayer(true)),
      );

      expect(state.online).toBe(false);
      expect(activityCalls.onlineSignals).toStrictEqual(["pulse", "release"]);
    }),
  );

  it.effect("announces idleness changes and leaves a steady idle tab to the heartbeat", () =>
    Effect.gen(function* () {
      const state = yield* makeState;
      const activityCalls = makeActivityCalls();
      const options = { reindexConnection: () => Effect.void };
      const layer = makeTestLayer({
        accessCalls: emptyAccessCalls(),
        activityCalls,
        allowedPostIds: new Set(),
        allowedTypingScopeKeys: new Set(),
      });

      yield* applyActivityState(onlineState(true), state, options).pipe(Effect.provide(layer));
      yield* applyActivityState(onlineState(true, true), state, options).pipe(
        Effect.provide(layer),
      );
      yield* applyActivityState(onlineState(true, true), state, options).pipe(
        Effect.provide(layer),
      );
      yield* applyActivityState(onlineState(true), state, options).pipe(Effect.provide(layer));

      expect(activityCalls.onlineSignals).toStrictEqual(["pulse", "pulse idle", "pulse"]);
    }),
  );

  it.effect("lets a member who appears offline watch everyone without a lease of their own", () =>
    Effect.gen(function* () {
      const state = yield* makeState;
      const activityCalls = makeActivityCalls();
      const reindexedOnline: boolean[] = [];
      const options = {
        reindexConnection: (reindexed: ConnectionState) =>
          Effect.sync(() => {
            reindexedOnline.push(reindexed.online);
          }),
      };
      const layer = makeTestLayer({
        accessCalls: emptyAccessCalls(),
        activityCalls,
        allowedPostIds: new Set(),
        allowedTypingScopeKeys: new Set(),
        hiddenMember: true,
      });

      yield* applyActivityState(onlineState(true), state, options).pipe(Effect.provide(layer));
      yield* applyActivityState(onlineState(true, true), state, options).pipe(
        Effect.provide(layer),
      );

      expect(state).toMatchObject({ online: true, invisible: true });
      expect(activityCalls.onlineSignals).toStrictEqual([]);
      expect(reindexedOnline).toStrictEqual([true, true]);
      expect(yield* state.mailbox.take).toMatchObject({ kind: "onlineSnapshot" });
    }),
  );

  it.effect("withdraws the lease at once when a member starts appearing offline", () =>
    Effect.gen(function* () {
      const state = yield* makeState;
      const activityCalls = makeActivityCalls();
      const options = { reindexConnection: () => Effect.void };
      const makeLayer = (hiddenMember: boolean) =>
        makeTestLayer({
          accessCalls: emptyAccessCalls(),
          activityCalls,
          allowedPostIds: new Set(),
          allowedTypingScopeKeys: new Set(),
          hiddenMember,
        });

      yield* applyActivityState(onlineState(true), state, options).pipe(
        Effect.provide(makeLayer(false)),
      );
      yield* applyActivityState(onlineState(true), state, options).pipe(
        Effect.provide(makeLayer(true)),
      );
      yield* applyActivityState(onlineState(true), state, options).pipe(
        Effect.provide(makeLayer(false)),
      );

      expect(activityCalls.onlineSignals).toStrictEqual(["pulse", "hide", "pulse"]);
    }),
  );
});
