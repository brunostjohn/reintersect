import type { ActivityStreamEvent } from "@reintersect/effect/schema";
import type { ConnectionState } from "./connections";
import { describe, expect, it } from "@effect/vitest";
import { Duration, Effect, Mailbox, Option } from "effect";
import { offerOnline, onlinePresenceView } from "./online";

const makeState: Effect.Effect<ConnectionState> = Effect.gen(function* () {
  const mailbox = yield* Mailbox.make<ActivityStreamEvent>();
  return {
    activeTyping: null,
    connectionId: "connection-1",
    focused: false,
    lastSentOnline: null,
    lastSentTyping: new Map(),
    lastSentViewing: new Map(),
    mailbox,
    memberId: "alice",
    observedPostIds: new Set(),
    online: true,
    idle: false,
    invisible: false,
    orgId: "org-1",
    userId: "user-alice",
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

const view = (memberIds: string[], idleMemberIds: string[] = []) =>
  onlinePresenceView({ memberIds, idleMemberIds });

const nextEvent = (state: ConnectionState) =>
  state.mailbox.take.pipe(Effect.timeoutOption(Duration.zero));

describe("offerOnline", () => {
  it.effect("sends a full snapshot first, then only what changed", () =>
    Effect.gen(function* () {
      const state = yield* makeState;

      expect(yield* offerOnline(state, view(["alice", "bob"]))).toBe(true);
      expect(yield* nextEvent(state)).toStrictEqual(
        Option.some({ kind: "onlineSnapshot", memberIds: ["alice", "bob"], idleMemberIds: [] }),
      );

      expect(yield* offerOnline(state, view(["alice", "carol"]))).toBe(true);
      expect(yield* nextEvent(state)).toStrictEqual(
        Option.some({
          kind: "onlineChanged",
          onlineMemberIds: ["carol"],
          offlineMemberIds: ["bob"],
          idleMemberIds: [],
          activeMemberIds: [],
        }),
      );
    }),
  );

  it.effect("stays quiet when the online members did not change", () =>
    Effect.gen(function* () {
      const state = yield* makeState;

      yield* offerOnline(state, view(["alice", "bob"], ["bob"]));
      yield* nextEvent(state);

      expect(yield* offerOnline(state, view(["bob", "alice"], ["bob"]))).toBe(false);
      expect(yield* nextEvent(state)).toStrictEqual(Option.none());
    }),
  );

  it.effect("reports members going idle, coming back, and arriving idle", () =>
    Effect.gen(function* () {
      const state = yield* makeState;

      yield* offerOnline(state, view(["alice", "bob"], ["bob"]));
      expect(yield* nextEvent(state)).toStrictEqual(
        Option.some({
          kind: "onlineSnapshot",
          memberIds: ["alice", "bob"],
          idleMemberIds: ["bob"],
        }),
      );

      yield* offerOnline(state, view(["alice", "bob", "carol"], ["alice", "carol"]));
      expect(yield* nextEvent(state)).toStrictEqual(
        Option.some({
          kind: "onlineChanged",
          onlineMemberIds: ["carol"],
          offlineMemberIds: [],
          idleMemberIds: ["alice", "carol"],
          activeMemberIds: ["bob"],
        }),
      );

      yield* offerOnline(state, view(["bob"]));
      expect(yield* nextEvent(state)).toStrictEqual(
        Option.some({
          kind: "onlineChanged",
          onlineMemberIds: [],
          offlineMemberIds: ["alice", "carol"],
          idleMemberIds: [],
          activeMemberIds: [],
        }),
      );
    }),
  );

  it.effect("never offers presence to a connection that is not online", () =>
    Effect.gen(function* () {
      const state = yield* makeState;
      state.online = false;

      expect(yield* offerOnline(state, view(["alice", "bob"]))).toBe(false);
      expect(yield* nextEvent(state)).toStrictEqual(Option.none());
      expect(state.lastSentOnline).toBeNull();
    }),
  );
});
