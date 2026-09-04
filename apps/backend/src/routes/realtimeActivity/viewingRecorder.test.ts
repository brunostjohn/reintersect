import type { ActivityStreamEvent } from "@reintersect/effect/schema";
import type { ConnectionState } from "./connections";
import type { ViewingTransitions } from "./viewingRecorder";
import { describe, expect, it } from "@effect/vitest";
import { RecentActivityTest, RecentActivityTestLayer } from "@reintersect/effect/test";
import { Effect, Mailbox } from "effect";
import { recordViewingTransitions } from "./viewingRecorder";

const makeState: Effect.Effect<ConnectionState> = Effect.gen(function* () {
  const mailbox = yield* Mailbox.make<ActivityStreamEvent>();
  return {
    activeTyping: null,
    connectionId: "connection-1",
    focused: true,
    lastSentTyping: new Map(),
    lastSentViewing: new Map(),
    mailbox,
    memberId: "alice",
    observedPostIds: new Set(),
    orgId: "org-1",
    userId: "user-alice",
    viewingPostId: null,
    viewingDmMemberId: null,
    viewingAgentConversationId: null,
    lastRecordedViewingPostId: null,
    lastRecordedDmMemberId: null,
    lastRecordedAgentConversationId: null,
    watchedTypingScopes: new Map(),
  };
});

const transitions = (overrides: Partial<ViewingTransitions>): ViewingTransitions => ({
  nextViewingAgentConversationId: null,
  nextViewingDmMemberId: null,
  nextViewingPostId: null,
  ...overrides,
});

describe("recordViewingTransitions", () => {
  it.effect("records a post view once across a null gap and again after a real change", () =>
    Effect.gen(function* () {
      const state = yield* makeState;
      const recentActivity = yield* RecentActivityTest;

      yield* recordViewingTransitions(state, transitions({ nextViewingPostId: "post-a" }));
      yield* recordViewingTransitions(state, transitions({ nextViewingPostId: null }));
      yield* recordViewingTransitions(state, transitions({ nextViewingPostId: "post-a" }));
      yield* recordViewingTransitions(state, transitions({ nextViewingPostId: "post-b" }));
      yield* recordViewingTransitions(state, transitions({ nextViewingPostId: "post-a" }));

      const recorded = yield* recentActivity.getRecorded;

      expect(recorded.map(({ memberId }) => memberId)).toStrictEqual(["alice", "alice", "alice"]);
      expect(recorded.map(({ entry }) => entry)).toMatchObject([
        { kind: "postViewed", postId: "post-a" },
        { kind: "postViewed", postId: "post-b" },
        { kind: "postViewed", postId: "post-a" },
      ]);
      expect(state.lastRecordedViewingPostId).toBe("post-a");
    }).pipe(Effect.provide(RecentActivityTestLayer)),
  );

  it.effect("keeps the DM and agent conversation lanes independent of the post lane", () =>
    Effect.gen(function* () {
      const state = yield* makeState;
      const recentActivity = yield* RecentActivityTest;

      yield* recordViewingTransitions(
        state,
        transitions({ nextViewingPostId: "post-a", nextViewingDmMemberId: "bob" }),
      );
      yield* recordViewingTransitions(
        state,
        transitions({ nextViewingPostId: "post-a", nextViewingDmMemberId: "bob" }),
      );
      yield* recordViewingTransitions(
        state,
        transitions({ nextViewingAgentConversationId: "conversation-1" }),
      );
      yield* recordViewingTransitions(
        state,
        transitions({
          nextViewingAgentConversationId: "conversation-1",
          nextViewingDmMemberId: "bob",
        }),
      );

      const recorded = yield* recentActivity.getRecorded;

      expect(recorded.map(({ entry }) => entry)).toMatchObject([
        { kind: "postViewed", postId: "post-a" },
        { kind: "dmViewed", memberId: "bob" },
        { kind: "agentConversationViewed", conversationId: "conversation-1" },
      ]);
      expect(state.lastRecordedDmMemberId).toBe("bob");
      expect(state.lastRecordedAgentConversationId).toBe("conversation-1");
    }).pipe(Effect.provide(RecentActivityTestLayer)),
  );
});
