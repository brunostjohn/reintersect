import type { ActivityStreamEvent } from "@reintersect/effect/schema";
import type { Context } from "effect";
import type { ConnectionState } from "./connections";
import { describe, expect, it } from "@effect/vitest";
import { Deferred, Effect, Fiber, Layer, Mailbox, Ref } from "effect";
import { RealtimeActivityService } from "#services/realtimeActivity";
import {
  type OnlineAccess,
  RealtimeActivityAccessCache,
} from "#services/realtimeActivityAccessCache";
import { refreshConnectionPresence } from "./presenceHeartbeat";

const makeState: Effect.Effect<ConnectionState> = Effect.gen(function* () {
  const mailbox = yield* Mailbox.make<ActivityStreamEvent>();
  return {
    activeTyping: null,
    connectionId: "connection-1",
    focused: false,
    lastSentTyping: new Map(),
    lastSentOnline: null,
    lastSentViewing: new Map(),
    online: false,
    idle: false,
    invisible: false,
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
    lastRecordedCircleView: null,
    viewingChatTeamId: null,
    watchedTypingScopes: new Map(),
  };
});

interface MakeActivityLayerOptions {
  readonly onlineAccess?: OnlineAccess;
  readonly hideOnline?: () => Effect.Effect<void>;
  readonly pulseCircleChatViewing?: (options: { teamId: string }) => Effect.Effect<void>;
  readonly pulseFocused?: () => Effect.Effect<void>;
  readonly pulseMessageViewing?: (options: { memberId: string }) => Effect.Effect<void>;
  readonly pulseOnline?: (options: { idle: boolean; silent?: boolean }) => Effect.Effect<void>;
  readonly releaseOnline?: () => Effect.Effect<void>;
  readonly stopCircleChatViewing?: (options: { teamId: string }) => Effect.Effect<void>;
  readonly stopFocused?: () => Effect.Effect<void>;
  readonly stopMessageViewing?: (options: { memberId: string }) => Effect.Effect<void>;
}

const makeActivityLayer = ({
  onlineAccess = "visible",
  hideOnline = () => Effect.void,
  pulseCircleChatViewing = () => Effect.void,
  pulseFocused = () => Effect.void,
  pulseMessageViewing = () => Effect.void,
  pulseOnline = () => Effect.void,
  releaseOnline = () => Effect.void,
  stopCircleChatViewing = () => Effect.void,
  stopFocused = () => Effect.void,
  stopMessageViewing = () => Effect.void,
}: MakeActivityLayerOptions) =>
  Layer.succeed(RealtimeActivityService, {
    hideOnline,
    pulseCircleChatViewing,
    pulseFocused,
    pulseMessageViewing,
    pulseOnline,
    releaseOnline,
    pulseTyping: () => Effect.void,
    pulseViewing: () => Effect.void,
    stopCircleChatViewing,
    stopFocused,
    stopMessageViewing,
    stopTyping: () => Effect.void,
    stopViewing: () => Effect.void,
    typingMembers: () => Effect.succeed([]),
    typingSnapshot: () => Effect.succeed([]),
    viewingMembers: () => Effect.succeed([]),
    viewingSnapshot: () => Effect.succeed([]),
  } as unknown as Context.Tag.Service<typeof RealtimeActivityService>).pipe(
    Layer.merge(
      Layer.succeed(RealtimeActivityAccessCache, {
        onlineAccess: () => Effect.succeed(onlineAccess),
      } as unknown as Context.Tag.Service<typeof RealtimeActivityAccessCache>),
    ),
  );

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

  it.effect(
    "compensates when leaving the chat stops its presence during an in-flight heartbeat",
    () =>
      Effect.gen(function* () {
        const pulseStarted = yield* Deferred.make<void>();
        const finishPulse = yield* Deferred.make<void>();
        const present = yield* Ref.make(false);
        const stopCount = yield* Ref.make(0);

        const stopCircleChatViewing = () =>
          Effect.all([Ref.set(present, false), Ref.update(stopCount, (count) => count + 1)], {
            discard: true,
          });
        const layer = makeActivityLayer({
          pulseCircleChatViewing: ({ teamId }) =>
            Effect.gen(function* () {
              expect(teamId).toBe("team-1");
              yield* Deferred.succeed(pulseStarted, undefined);
              yield* Deferred.await(finishPulse);
              yield* Ref.set(present, true);
            }),
          stopCircleChatViewing,
        });
        const state = yield* makeState;
        state.focused = true;
        state.viewingChatTeamId = "team-1";

        const heartbeat = yield* refreshConnectionPresence(state).pipe(
          Effect.provide(layer),
          Effect.fork,
        );
        yield* Deferred.await(pulseStarted);

        state.viewingChatTeamId = null;
        yield* stopCircleChatViewing();
        yield* Deferred.succeed(finishPulse, undefined);
        yield* Fiber.join(heartbeat);

        expect(yield* Ref.get(present)).toBe(false);
        expect(yield* Ref.get(stopCount)).toBe(2);
      }),
  );

  it.effect("leaves circle chat presence alone while the tab is not focused", () =>
    Effect.gen(function* () {
      const pulseCount = yield* Ref.make(0);

      const layer = makeActivityLayer({
        pulseCircleChatViewing: () => Ref.update(pulseCount, (count) => count + 1),
      });
      const state = yield* makeState;
      state.viewingChatTeamId = "team-1";

      yield* refreshConnectionPresence(state).pipe(Effect.provide(layer));

      expect(yield* Ref.get(pulseCount)).toBe(0);
    }),
  );

  it.effect(
    "refreshes the online lease silently and releases it if the client left mid-pulse",
    () =>
      Effect.gen(function* () {
        const pulseStarted = yield* Deferred.make<void>();
        const finishPulse = yield* Deferred.make<void>();
        const silentPulses = yield* Ref.make<ReadonlyArray<boolean | undefined>>([]);
        const releaseCount = yield* Ref.make(0);

        const layer = makeActivityLayer({
          pulseOnline: ({ silent }) =>
            Effect.gen(function* () {
              yield* Ref.update(silentPulses, (pulses) => [...pulses, silent]);
              yield* Deferred.succeed(pulseStarted, undefined);
              yield* Deferred.await(finishPulse);
            }),
          releaseOnline: () => Ref.update(releaseCount, (count) => count + 1),
        });
        const state = yield* makeState;
        state.online = true;

        const heartbeat = yield* refreshConnectionPresence(state).pipe(
          Effect.provide(layer),
          Effect.fork,
        );
        yield* Deferred.await(pulseStarted);

        state.online = false;
        yield* Deferred.succeed(finishPulse, undefined);
        yield* Fiber.join(heartbeat);

        expect(yield* Ref.get(silentPulses)).toStrictEqual([true]);
        expect(yield* Ref.get(releaseCount)).toBe(1);
      }),
  );

  it.effect("drops the online lease of a member who has been deactivated", () =>
    Effect.gen(function* () {
      const pulseCount = yield* Ref.make(0);
      const releaseCount = yield* Ref.make(0);

      const layer = makeActivityLayer({
        onlineAccess: "denied",
        pulseOnline: () => Ref.update(pulseCount, (count) => count + 1),
        releaseOnline: () => Ref.update(releaseCount, (count) => count + 1),
      });
      const state = yield* makeState;
      state.online = true;

      yield* refreshConnectionPresence(state).pipe(Effect.provide(layer));

      expect(state.online).toBe(false);
      expect(yield* Ref.get(pulseCount)).toBe(0);
      expect(yield* Ref.get(releaseCount)).toBe(1);
    }),
  );

  it.effect("keeps an idle connection's lease idle on the server heartbeat", () =>
    Effect.gen(function* () {
      const pulses = yield* Ref.make<ReadonlyArray<{ idle: boolean; silent?: boolean }>>([]);

      const layer = makeActivityLayer({
        pulseOnline: ({ idle, silent }) => Ref.update(pulses, (all) => [...all, { idle, silent }]),
      });
      const state = yield* makeState;
      state.online = true;
      state.idle = true;

      yield* refreshConnectionPresence(state).pipe(Effect.provide(layer));

      expect(yield* Ref.get(pulses)).toStrictEqual([{ idle: true, silent: true }]);
    }),
  );

  it.effect("withdraws the lease once the member appears offline and keeps the connection", () =>
    Effect.gen(function* () {
      const pulseCount = yield* Ref.make(0);
      const hideCount = yield* Ref.make(0);

      const layer = makeActivityLayer({
        onlineAccess: "hidden",
        pulseOnline: () => Ref.update(pulseCount, (count) => count + 1),
        hideOnline: () => Ref.update(hideCount, (count) => count + 1),
      });
      const state = yield* makeState;
      state.online = true;

      yield* refreshConnectionPresence(state).pipe(Effect.provide(layer));
      yield* refreshConnectionPresence(state).pipe(Effect.provide(layer));

      expect(state).toMatchObject({ online: true, invisible: true });
      expect(yield* Ref.get(pulseCount)).toBe(0);
      expect(yield* Ref.get(hideCount)).toBe(1);
    }),
  );

  it.effect("announces the member again once appearing offline ends", () =>
    Effect.gen(function* () {
      const pulses = yield* Ref.make<ReadonlyArray<boolean | undefined>>([]);

      const layer = makeActivityLayer({
        pulseOnline: ({ silent }) => Ref.update(pulses, (all) => [...all, silent]),
      });
      const state = yield* makeState;
      state.online = true;
      state.invisible = true;

      yield* refreshConnectionPresence(state).pipe(Effect.provide(layer));
      yield* refreshConnectionPresence(state).pipe(Effect.provide(layer));

      expect(state.invisible).toBe(false);
      expect(yield* Ref.get(pulses)).toStrictEqual([false, true]);
    }),
  );
});
