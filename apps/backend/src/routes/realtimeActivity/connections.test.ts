import type { ActivityStreamEvent } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import {
  activityScopeKey,
  circleChatViewingRedisKey,
  memberFocusedRedisKey,
  messageViewingRedisKey,
} from "@reintersect/effect/schema";
import { RedisTestLayer, runRedisCommand } from "@reintersect/effect/test/redis";
import { type Context, Effect, Layer, Mailbox, Option } from "effect";
import { RealtimeActivityService } from "#services/realtimeActivity";
import { RealtimeActivityAccessCache } from "#services/realtimeActivityAccessCache";
import { actorFor, makeConnectionRegistry } from "./connections";

const ORG_ID = "org1";
const POST_ID = "post1";
const aliceSession = { memberId: "alice", orgId: ORG_ID, userId: "user-alice" };
const postScope = { kind: "post", postId: POST_ID } as const;

/** Allow-everything access cache; these tests cover lifecycle, not authorization. */
const accessCacheStub = Layer.succeed(RealtimeActivityAccessCache, {
  accessiblePostIds: (postIds: readonly string[]) => Effect.succeed(new Set(postIds)),
  allowedTypingScopes: (scopes: ReadonlyMap<string, unknown>) =>
    Effect.succeed(new Set(scopes.keys())),
  clearConnectionAccess: () => Effect.void,
  isPostAccessible: () => Effect.succeed(true),
  isTypingScopeAllowed: () => Effect.succeed(true),
  pruneConnectionAccess: () => Effect.void,
} as unknown as Context.Tag.Service<typeof RealtimeActivityAccessCache>);

const brokerStub = { detach: () => Effect.void };

const RegistryTestLayer = Layer.merge(
  RealtimeActivityService.Default.pipe(Layer.provideMerge(RedisTestLayer)),
  accessCacheStub,
);

const registerConnection = (
  registry: Effect.Effect.Success<ReturnType<typeof makeConnectionRegistry>>,
  clientId: number,
  session: typeof aliceSession,
) =>
  Effect.gen(function* () {
    const mailbox = yield* Mailbox.make<ActivityStreamEvent>();
    return yield* registry.register(clientId, session, mailbox);
  });

describe("realtime activity connection registry", () => {
  it.effect("stopActiveTyping removes the signal and clears the active scope", () =>
    Effect.gen(function* () {
      const registry = yield* makeConnectionRegistry(brokerStub);
      const activity = yield* RealtimeActivityService;
      const state = yield* registerConnection(registry, 1, aliceSession);

      state.activeTyping = { scopeKey: activityScopeKey(postScope, "alice"), scope: postScope };
      yield* activity.pulseTyping({ scope: postScope, actor: actorFor(state), orgId: ORG_ID });
      expect(yield* activity.typingSnapshot(postScope, "bob")).toStrictEqual(["alice"]);

      yield* registry.stopActiveTyping(state);

      expect(state.activeTyping).toBeNull();
      expect(yield* activity.typingSnapshot(postScope, "bob")).toStrictEqual([]);

      // A second stop is a no-op.
      yield* registry.stopActiveTyping(state);
      expect(state.activeTyping).toBeNull();
    }).pipe(Effect.provide(RegistryTestLayer)),
  );

  it.effect("cleanupConnection clears typing, viewing, and the registry entry", () =>
    Effect.gen(function* () {
      const registry = yield* makeConnectionRegistry(brokerStub);
      const activity = yield* RealtimeActivityService;
      const state = yield* registerConnection(registry, 1, aliceSession);

      state.activeTyping = { scopeKey: activityScopeKey(postScope, "alice"), scope: postScope };
      yield* activity.pulseTyping({ scope: postScope, actor: actorFor(state), orgId: ORG_ID });
      state.focused = true;
      yield* activity.pulseFocused({ actor: actorFor(state) });
      state.viewingPostId = POST_ID;
      yield* activity.pulseViewing({ postId: POST_ID, actor: actorFor(state), orgId: ORG_ID });
      state.viewingDmMemberId = "bob";
      yield* activity.pulseMessageViewing({ memberId: "bob", actor: actorFor(state) });
      state.viewingChatTeamId = "team1";
      yield* activity.pulseCircleChatViewing({ teamId: "team1", actor: actorFor(state) });

      yield* registry.cleanupConnection(1, state);

      expect(state.activeTyping).toBeNull();
      expect(state.focused).toBe(false);
      expect(state.viewingPostId).toBeNull();
      expect(state.viewingDmMemberId).toBeNull();
      expect(state.viewingChatTeamId).toBeNull();
      expect(yield* activity.typingSnapshot(postScope, "bob")).toStrictEqual([]);
      expect(yield* activity.viewingSnapshot(POST_ID, "bob")).toStrictEqual([]);
      expect(
        yield* runRedisCommand((redis) => redis.zcard(messageViewingRedisKey("alice", "bob"))),
      ).toBe(0);
      expect(yield* runRedisCommand((redis) => redis.zcard(memberFocusedRedisKey("alice")))).toBe(
        0,
      );
      expect(
        yield* runRedisCommand((redis) => redis.zcard(circleChatViewingRedisKey("team1"))),
      ).toBe(0);
      expect(registry.get(1, aliceSession)).toStrictEqual(Option.none());
    }).pipe(Effect.provide(RegistryTestLayer)),
  );

  it.effect("get returns the registered state only for the matching session", () =>
    Effect.gen(function* () {
      const registry = yield* makeConnectionRegistry(brokerStub);

      expect(registry.get(1, aliceSession)).toStrictEqual(Option.none());

      const state = yield* registerConnection(registry, 1, aliceSession);
      expect(registry.get(1, aliceSession)).toStrictEqual(Option.some(state));
      expect(registry.get(1, { memberId: "bob", orgId: ORG_ID, userId: "user-bob" })).toStrictEqual(
        Option.none(),
      );
    }).pipe(Effect.provide(RegistryTestLayer)),
  );

  it.effect("register replaces existing state and cleans up the previous member's signals", () =>
    Effect.gen(function* () {
      const registry = yield* makeConnectionRegistry(brokerStub);
      const activity = yield* RealtimeActivityService;

      const state = yield* registerConnection(registry, 1, aliceSession);
      state.activeTyping = { scopeKey: activityScopeKey(postScope, "alice"), scope: postScope };
      yield* activity.pulseTyping({ scope: postScope, actor: actorFor(state), orgId: ORG_ID });

      const replaced = yield* registerConnection(registry, 1, {
        memberId: "bob",
        orgId: ORG_ID,
        userId: "user-bob",
      });

      expect(replaced).not.toBe(state);
      // The previous member's typing signal was cleaned up with their state.
      expect(yield* activity.typingSnapshot(postScope, "carol")).toStrictEqual([]);
    }).pipe(Effect.provide(RegistryTestLayer)),
  );
});
