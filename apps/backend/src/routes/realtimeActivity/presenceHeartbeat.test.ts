import type { ActivityStreamEvent } from "@reintersect/effect/schema";
import type { Context } from "effect";
import type { ConnectionState } from "./connections";
import { describe, expect, it } from "@effect/vitest";
import { Deferred, Effect, Fiber, Layer, Mailbox, Ref } from "effect";
import { RealtimeActivityService } from "#services/realtimeActivity";
import { refreshConnectionPresence } from "./presenceHeartbeat";

const makeState: Effect.Effect<ConnectionState> = Effect.gen(function* () {
  const mailbox = yield* Mailbox.make<ActivityStreamEvent>();
  return {
    activeTyping: null,
    connectionId: "connection-1",
    focused: false,
    lastSentTyping: new Map(),
    lastSentViewing: new Map(),
    mailbox,
    memberId: "alice",
    observedPostIds: new Set(),
    orgId: "org-1",
    userId: "user-alice",
    viewingDmMemberId: null,
    viewingAgentConversationId: null,
    viewingPostId: null,
    lastRecordedViewingPostId: null,
    lastRecordedDmMemberId: null,
    lastRecordedAgentConversationId: null,
    watchedTypingScopes: new Map(),
  };
});

interface MakeActivityLayerOptions {
  readonly pulseFocused?: () => Effect.Effect<void>;
  readonly pulseMessageViewing?: (options: { memberId: string }) => Effect.Effect<void>;
  readonly stopFocused?: () => Effect.Effect<void>;
  readonly stopMessageViewing?: (options: { memberId: string }) => Effect.Effect<void>;
}

const makeActivityLayer = ({
  pulseFocused = () => Effect.void,
  pulseMessageViewing = () => Effect.void,
  stopFocused = () => Effect.void,
  stopMessageViewing = () => Effect.void,
}: MakeActivityLayerOptions) =>
  Layer.succeed(RealtimeActivityService, {
    pulseFocused,
    pulseMessageViewing,
    pulseTyping: () => Effect.void,
    pulseViewing: () => Effect.void,
    stopFocused,
    stopMessageViewing,
    stopTyping: () => Effect.void,
    stopViewing: () => Effect.void,
    typingMembers: () => Effect.succeed([]),
    typingSnapshot: () => Effect.succeed([]),
    viewingMembers: () => Effect.succeed([]),
    viewingSnapshot: () => Effect.succeed([]),
  } as unknown as Context.Tag.Service<typeof RealtimeActivityService>);

describe("refreshConnectionPresence", () => {
  it.effect("compensates when blur stops focus during an in-flight heartbeat", () =>
    Effect.gen(function* () {
      const pulseStarted = yield* Deferred.make<void>();
      const finishPulse = yield* Deferred.make<void>();
      const present = yield* Ref.make(false);
      const stopCount = yield* Ref.make(0);
      const stopFocused = () =>
        Effect.all([Ref.set(present, false), Ref.update(stopCount, (count) => count + 1)], {
          discard: true,
        });
      const layer = makeActivityLayer({
        pulseFocused: () =>
          Effect.gen(function* () {
            yield* Deferred.succeed(pulseStarted, undefined);
            yield* Deferred.await(finishPulse);
            yield* Ref.set(present, true);
          }),
        stopFocused,
      });
      const state = yield* makeState;
      state.focused = true;

      const heartbeat = yield* refreshConnectionPresence(state).pipe(
        Effect.provide(layer),
        Effect.fork,
      );
      yield* Deferred.await(pulseStarted);

      state.focused = false;
      yield* stopFocused();
      yield* Deferred.succeed(finishPulse, undefined);
      yield* Fiber.join(heartbeat);

      expect(yield* Ref.get(present)).toBe(false);
      expect(yield* Ref.get(stopCount)).toBe(2);
    }),
  );

  it.effect("compensates when navigation stops DM presence during an in-flight heartbeat", () =>
    Effect.gen(function* () {
      const pulseStarted = yield* Deferred.make<void>();
      const finishPulse = yield* Deferred.make<void>();
      const present = yield* Ref.make(false);
      const stopCount = yield* Ref.make(0);
      const stopMessageViewing = () =>
        Effect.all([Ref.set(present, false), Ref.update(stopCount, (count) => count + 1)], {
          discard: true,
        });
      const layer = makeActivityLayer({
        pulseMessageViewing: ({ memberId }) =>
          Effect.gen(function* () {
            expect(memberId).toBe("bob");
            yield* Deferred.succeed(pulseStarted, undefined);
            yield* Deferred.await(finishPulse);
            yield* Ref.set(present, true);
          }),
        stopMessageViewing,
      });
      const state = yield* makeState;
      state.focused = true;
      state.viewingDmMemberId = "bob";

      const heartbeat = yield* refreshConnectionPresence(state).pipe(
        Effect.provide(layer),
        Effect.fork,
      );
      yield* Deferred.await(pulseStarted);

      state.viewingDmMemberId = null;
      yield* stopMessageViewing();
      yield* Deferred.succeed(finishPulse, undefined);
      yield* Fiber.join(heartbeat);

      expect(yield* Ref.get(present)).toBe(false);
      expect(yield* Ref.get(stopCount)).toBe(2);
    }),
  );
});
