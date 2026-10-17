import { describe, expect, it } from "@effect/vitest";
import {
  circleChatViewingRedisKey,
  memberFocusedRedisKey,
  messageViewingRedisKey,
  ONLINE_SCOPE_KEY,
  orgActivityChannel,
  orgIdleRedisKey,
  orgOnlineRedisKey,
  typingRedisKey,
  viewingRedisKey,
} from "@reintersect/effect/schema";
import {
  observeRedisPublications,
  RedisTestLayer,
  runRedisCommand,
} from "@reintersect/effect/test/redis";
import { Effect, Layer, TestClock } from "effect";
import { RealtimeActivityService } from "./realtimeActivity";

const ORG_ID = "realtime-activity-service-org";
const POST_ID = "post1";

const ActivityTestLayer = RealtimeActivityService.Default.pipe(Layer.provideMerge(RedisTestLayer));

const postScope = { kind: "post", postId: POST_ID } as const;

describe("RealtimeActivityService", () => {
  it.effect("aggregates distinct typing members and excludes the receiver", () =>
    Effect.gen(function* () {
      const activity = yield* RealtimeActivityService;

      yield* activity.pulseTyping({
        scope: postScope,
        actor: { memberId: "alice", connectionId: "c1" },
        orgId: ORG_ID,
      });
      yield* activity.pulseTyping({
        scope: postScope,
        actor: { memberId: "alice", connectionId: "c2" },
        orgId: ORG_ID,
      });
      yield* activity.pulseTyping({
        scope: postScope,
        actor: { memberId: "bob", connectionId: "c3" },
        orgId: ORG_ID,
      });

      expect(yield* activity.typingSnapshot(postScope, "bob")).toStrictEqual(["alice"]);
      expect((yield* activity.typingSnapshot(postScope, "carol")).sort()).toStrictEqual([
        "alice",
        "bob",
      ]);
    }).pipe(Effect.provide(ActivityTestLayer)),
  );

  it.effect("stop typing removes only that connection's instance", () =>
    Effect.gen(function* () {
      const activity = yield* RealtimeActivityService;

      yield* activity.pulseTyping({
        scope: postScope,
        actor: { memberId: "alice", connectionId: "c1" },
        orgId: ORG_ID,
      });
      yield* activity.pulseTyping({
        scope: postScope,
        actor: { memberId: "alice", connectionId: "c2" },
        orgId: ORG_ID,
      });

      yield* activity.stopTyping({
        scope: postScope,
        actor: { memberId: "alice", connectionId: "c1" },
        orgId: ORG_ID,
      });
      expect(yield* activity.typingSnapshot(postScope, "bob")).toStrictEqual(["alice"]);

      yield* activity.stopTyping({
        scope: postScope,
        actor: { memberId: "alice", connectionId: "c2" },
        orgId: ORG_ID,
      });
      expect(yield* activity.typingSnapshot(postScope, "bob")).toStrictEqual([]);
    }).pipe(Effect.provide(ActivityTestLayer)),
  );

  it.effect("typing entries expire after the typing TTL", () =>
    Effect.gen(function* () {
      const activity = yield* RealtimeActivityService;

      yield* activity.pulseTyping({
        scope: postScope,
        actor: { memberId: "alice", connectionId: "c1" },
        orgId: ORG_ID,
      });

      yield* TestClock.adjust("9 seconds");
      expect(yield* activity.typingSnapshot(postScope, "bob")).toStrictEqual(["alice"]);

      yield* TestClock.adjust("2 seconds");
      expect(yield* activity.typingSnapshot(postScope, "bob")).toStrictEqual([]);
    }).pipe(Effect.provide(ActivityTestLayer)),
  );

  it.effect("viewing snapshot is distinct members excluding the receiver", () =>
    Effect.gen(function* () {
      const activity = yield* RealtimeActivityService;

      yield* activity.pulseViewing({
        postId: POST_ID,
        actor: { memberId: "alice", connectionId: "c1" },
        orgId: ORG_ID,
      });
      yield* activity.pulseViewing({
        postId: POST_ID,
        actor: { memberId: "alice", connectionId: "c2" },
        orgId: ORG_ID,
      });
      yield* activity.pulseViewing({
        postId: POST_ID,
        actor: { memberId: "bob", connectionId: "c3" },
        orgId: ORG_ID,
      });

      expect(yield* activity.viewingSnapshot(POST_ID, "alice")).toStrictEqual(["bob"]);
      expect(yield* activity.viewingSnapshot(POST_ID, "carol")).toStrictEqual(["alice", "bob"]);
    }).pipe(Effect.provide(ActivityTestLayer)),
  );

  it.effect("viewing entries expire after the viewing TTL", () =>
    Effect.gen(function* () {
      const activity = yield* RealtimeActivityService;

      yield* activity.pulseViewing({
        postId: POST_ID,
        actor: { memberId: "alice", connectionId: "c1" },
        orgId: ORG_ID,
      });

      yield* TestClock.adjust("44 seconds");
      expect(yield* activity.viewingSnapshot(POST_ID, "bob")).toStrictEqual(["alice"]);

      yield* TestClock.adjust("2 seconds");
      expect(yield* activity.viewingSnapshot(POST_ID, "bob")).toStrictEqual([]);
    }).pipe(Effect.provide(ActivityTestLayer)),
  );

  it.effect("stopping one tab's viewing keeps the other tab counted", () =>
    Effect.gen(function* () {
      const activity = yield* RealtimeActivityService;

      yield* activity.pulseViewing({
        postId: POST_ID,
        actor: { memberId: "alice", connectionId: "c1" },
        orgId: ORG_ID,
      });
      yield* activity.pulseViewing({
        postId: POST_ID,
        actor: { memberId: "alice", connectionId: "c2" },
        orgId: ORG_ID,
      });

      yield* activity.stopViewing({
        postId: POST_ID,
        actor: { memberId: "alice", connectionId: "c1" },
        orgId: ORG_ID,
      });

      expect(yield* activity.viewingSnapshot(POST_ID, "bob")).toStrictEqual(["alice"]);
    }).pipe(Effect.provide(ActivityTestLayer)),
  );

  it.effect("publishes org invalidations with canonical scope keys", () =>
    Effect.gen(function* () {
      const activity = yield* RealtimeActivityService;
      const { publications } = yield* observeRedisPublications({
        operation: Effect.gen(function* () {
          yield* activity.pulseTyping({
            scope: postScope,
            actor: { memberId: "alice", connectionId: "c1" },
            orgId: ORG_ID,
          });
          yield* activity.pulseTyping({
            scope: postScope,
            actor: { memberId: "alice", connectionId: "c1" },
            orgId: ORG_ID,
            silent: true,
          });
          yield* activity.pulseViewing({
            postId: POST_ID,
            actor: { memberId: "alice", connectionId: "c1" },
            orgId: ORG_ID,
          });
          yield* activity.pulseViewing({
            postId: POST_ID,
            actor: { memberId: "alice", connectionId: "c1" },
            orgId: ORG_ID,
            silent: true,
          });
        }),
      });

      expect(publications).toStrictEqual([
        {
          channel: orgActivityChannel(ORG_ID),
          message: JSON.stringify({ scopeKey: `post:${POST_ID}:typing` }),
        },
        {
          channel: orgActivityChannel(ORG_ID),
          message: JSON.stringify({ scopeKey: `post:${POST_ID}:viewing` }),
        },
      ]);
    }).pipe(Effect.provide(ActivityTestLayer)),
  );

  it.effect("dm typing is conversation scoped regardless of direction", () =>
    Effect.gen(function* () {
      const activity = yield* RealtimeActivityService;
      const { publications } = yield* observeRedisPublications({
        operation: activity.pulseTyping({
          scope: { kind: "message", memberId: "bob" },
          actor: { memberId: "alice", connectionId: "c1" },
          orgId: ORG_ID,
        }),
      });

      // bob reads the scope from his perspective (partner alice)
      expect(
        yield* activity.typingSnapshot({ kind: "message", memberId: "alice" }, "bob"),
      ).toStrictEqual(["alice"]);

      // both directions resolve to the same redis key
      expect(typingRedisKey({ kind: "message", memberId: "bob" }, "alice")).toBe(
        typingRedisKey({ kind: "message", memberId: "alice" }, "bob"),
      );

      expect(publications).toStrictEqual([
        {
          channel: orgActivityChannel(ORG_ID),
          message: JSON.stringify({ scopeKey: "messages:dm:alice:bob:typing" }),
        },
      ]);
    }).pipe(Effect.provide(ActivityTestLayer)),
  );

  it.effect("tracks DM viewing per tab without publishing broker invalidations", () =>
    Effect.gen(function* () {
      const activity = yield* RealtimeActivityService;
      const firstTab = { memberId: "alice", connectionId: "c1" };
      const secondTab = { memberId: "alice", connectionId: "c2" };
      const key = messageViewingRedisKey("alice", "bob");

      const { publications } = yield* observeRedisPublications({
        operation: Effect.gen(function* () {
          yield* activity.pulseMessageViewing({ memberId: "bob", actor: firstTab });
          yield* activity.pulseMessageViewing({ memberId: "bob", actor: secondTab });
        }),
      });

      expect(yield* runRedisCommand((redis) => redis.zcard(key))).toBe(2);
      expect(publications).toStrictEqual([]);

      yield* activity.stopMessageViewing({ memberId: "bob", actor: firstTab });
      expect(yield* runRedisCommand((redis) => redis.zcard(key))).toBe(1);

      yield* activity.stopMessageViewing({ memberId: "bob", actor: secondTab });
      expect(yield* runRedisCommand((redis) => redis.zcard(key))).toBe(0);
    }).pipe(Effect.provide(ActivityTestLayer)),
  );

  it.effect("tracks circle chat viewing per tab without publishing broker invalidations", () =>
    Effect.gen(function* () {
      const activity = yield* RealtimeActivityService;
      const firstTab = { memberId: "alice", connectionId: "c1" };
      const secondTab = { memberId: "alice", connectionId: "c2" };
      const key = circleChatViewingRedisKey("team1");

      const { publications } = yield* observeRedisPublications({
        operation: Effect.gen(function* () {
          yield* activity.pulseCircleChatViewing({ teamId: "team1", actor: firstTab });
          yield* activity.pulseCircleChatViewing({ teamId: "team1", actor: secondTab });
        }),
      });

      expect(yield* runRedisCommand((redis) => redis.zrange(key, 0, -1))).toStrictEqual([
        "alice:c1",
        "alice:c2",
      ]);
      expect(publications).toStrictEqual([]);

      yield* activity.stopCircleChatViewing({ teamId: "team1", actor: firstTab });
      expect(yield* runRedisCommand((redis) => redis.zcard(key))).toBe(1);

      yield* activity.stopCircleChatViewing({ teamId: "team1", actor: secondTab });
      expect(yield* runRedisCommand((redis) => redis.zcard(key))).toBe(0);
    }).pipe(Effect.provide(ActivityTestLayer)),
  );

  it.effect("tracks focused dashboard presence per tab", () =>
    Effect.gen(function* () {
      const activity = yield* RealtimeActivityService;
      const firstTab = { memberId: "alice", connectionId: "c1" };
      const secondTab = { memberId: "alice", connectionId: "c2" };
      const key = memberFocusedRedisKey("alice");

      const { publications } = yield* observeRedisPublications({
        operation: Effect.gen(function* () {
          yield* activity.pulseFocused({ actor: firstTab });
          yield* activity.pulseFocused({ actor: secondTab });
        }),
      });

      expect(yield* runRedisCommand((redis) => redis.zcard(key))).toBe(2);
      expect(publications).toStrictEqual([]);

      yield* activity.stopFocused({ actor: firstTab });
      expect(yield* runRedisCommand((redis) => redis.zcard(key))).toBe(1);

      yield* activity.stopFocused({ actor: secondTab });
      expect(yield* runRedisCommand((redis) => redis.zcard(key))).toBe(0);
    }).pipe(Effect.provide(ActivityTestLayer)),
  );

  it.effect("viewing redis key is post scoped", () =>
    Effect.gen(function* () {
      const activity = yield* RealtimeActivityService;

      yield* activity.pulseViewing({
        postId: POST_ID,
        actor: { memberId: "alice", connectionId: "c1" },
        orgId: ORG_ID,
      });

      expect(yield* runRedisCommand((redis) => redis.exists(viewingRedisKey(POST_ID)))).toBe(1);
    }).pipe(Effect.provide(ActivityTestLayer)),
  );
});

describe("RealtimeActivityService online presence", () => {
  const aliceLaptop = { memberId: "alice", connectionId: "laptop" };
  const alicePhone = { memberId: "alice", connectionId: "phone" };
  const bob = { memberId: "bob", connectionId: "bob-tab" };

  it.effect("collapses every connection of a member into one online member", () =>
    Effect.gen(function* () {
      const activity = yield* RealtimeActivityService;

      yield* activity.pulseOnline({ actor: aliceLaptop, orgId: ORG_ID, idle: false });
      yield* activity.pulseOnline({ actor: alicePhone, orgId: ORG_ID, idle: false });
      yield* activity.pulseOnline({ actor: bob, orgId: ORG_ID, idle: false });

      expect((yield* activity.onlinePresence(ORG_ID)).memberIds.sort()).toStrictEqual([
        "alice",
        "bob",
      ]);
      expect(yield* runRedisCommand((redis) => redis.zcard(orgOnlineRedisKey(ORG_ID)))).toBe(3);
    }).pipe(Effect.provide(ActivityTestLayer)),
  );

  it.effect("keeps a member online while any of their connections holds a lease", () =>
    Effect.gen(function* () {
      const activity = yield* RealtimeActivityService;

      yield* activity.pulseOnline({ actor: aliceLaptop, orgId: ORG_ID, idle: false });
      yield* activity.pulseOnline({ actor: alicePhone, orgId: ORG_ID, idle: false });
      yield* activity.releaseOnline({ actor: aliceLaptop, orgId: ORG_ID });
      yield* TestClock.adjust("11 seconds");
      expect((yield* activity.onlinePresence(ORG_ID)).memberIds).toStrictEqual(["alice"]);

      yield* activity.releaseOnline({ actor: alicePhone, orgId: ORG_ID });
      yield* TestClock.adjust("11 seconds");
      expect((yield* activity.onlinePresence(ORG_ID)).memberIds).toStrictEqual([]);
    }).pipe(Effect.provide(ActivityTestLayer)),
  );

  it.effect("keeps a released connection online for the release grace only", () =>
    Effect.gen(function* () {
      const activity = yield* RealtimeActivityService;

      yield* activity.pulseOnline({ actor: aliceLaptop, orgId: ORG_ID, idle: false });
      yield* activity.releaseOnline({ actor: aliceLaptop, orgId: ORG_ID });

      yield* TestClock.adjust("9 seconds");
      expect((yield* activity.onlinePresence(ORG_ID)).memberIds).toStrictEqual(["alice"]);

      yield* TestClock.adjust("2 seconds");
      expect((yield* activity.onlinePresence(ORG_ID)).memberIds).toStrictEqual([]);
    }).pipe(Effect.provide(ActivityTestLayer)),
  );

  it.effect("expires a connection whose heartbeat stopped after the online TTL", () =>
    Effect.gen(function* () {
      const activity = yield* RealtimeActivityService;

      yield* activity.pulseOnline({ actor: aliceLaptop, orgId: ORG_ID, idle: false });
      yield* TestClock.adjust("30 seconds");
      yield* activity.pulseOnline({ actor: aliceLaptop, orgId: ORG_ID, idle: false, silent: true });

      yield* TestClock.adjust("44 seconds");
      expect((yield* activity.onlinePresence(ORG_ID)).memberIds).toStrictEqual(["alice"]);

      yield* TestClock.adjust("2 seconds");
      expect((yield* activity.onlinePresence(ORG_ID)).memberIds).toStrictEqual([]);
      expect(yield* runRedisCommand((redis) => redis.zcard(orgOnlineRedisKey(ORG_ID)))).toBe(0);
    }).pipe(Effect.provide(ActivityTestLayer)),
  );

  it.effect("never extends or resurrects a lease on release", () =>
    Effect.gen(function* () {
      const activity = yield* RealtimeActivityService;

      yield* activity.releaseOnline({ actor: bob, orgId: ORG_ID });
      expect(yield* runRedisCommand((redis) => redis.zcard(orgOnlineRedisKey(ORG_ID)))).toBe(0);

      yield* activity.pulseOnline({ actor: aliceLaptop, orgId: ORG_ID, idle: false });
      yield* TestClock.adjust("40 seconds");
      yield* activity.releaseOnline({ actor: aliceLaptop, orgId: ORG_ID });
      yield* TestClock.adjust("6 seconds");
      expect((yield* activity.onlinePresence(ORG_ID)).memberIds).toStrictEqual([]);
    }).pipe(Effect.provide(ActivityTestLayer)),
  );

  it.effect("never shows one organization's members to another", () =>
    Effect.gen(function* () {
      const activity = yield* RealtimeActivityService;

      yield* activity.pulseOnline({ actor: aliceLaptop, orgId: ORG_ID, idle: false });

      expect((yield* activity.onlinePresence("another-org")).memberIds).toStrictEqual([]);
      expect((yield* activity.onlinePresence(ORG_ID)).memberIds).toStrictEqual(["alice"]);
    }).pipe(Effect.provide(ActivityTestLayer)),
  );

  it.effect("publishes only when a connection first comes online", () =>
    Effect.gen(function* () {
      const activity = yield* RealtimeActivityService;

      const { publications } = yield* observeRedisPublications({
        operation: Effect.gen(function* () {
          yield* activity.pulseOnline({ actor: aliceLaptop, orgId: ORG_ID, idle: false });
          yield* activity.pulseOnline({
            actor: aliceLaptop,
            orgId: ORG_ID,
            idle: false,
            silent: true,
          });
          yield* activity.releaseOnline({ actor: aliceLaptop, orgId: ORG_ID });
        }),
      });

      expect(publications).toStrictEqual([
        {
          channel: orgActivityChannel(ORG_ID),
          message: JSON.stringify({ scopeKey: ONLINE_SCOPE_KEY }),
        },
      ]);
    }).pipe(Effect.provide(ActivityTestLayer)),
  );

  it.effect("shows a member idle only while every live connection is idle", () =>
    Effect.gen(function* () {
      const activity = yield* RealtimeActivityService;

      yield* activity.pulseOnline({ actor: aliceLaptop, orgId: ORG_ID, idle: true });
      yield* activity.pulseOnline({ actor: alicePhone, orgId: ORG_ID, idle: false });
      yield* activity.pulseOnline({ actor: bob, orgId: ORG_ID, idle: true });

      expect(yield* activity.onlinePresence(ORG_ID)).toStrictEqual({
        memberIds: expect.arrayContaining(["alice", "bob"]),
        idleMemberIds: ["bob"],
      });

      yield* activity.pulseOnline({ actor: alicePhone, orgId: ORG_ID, idle: true });

      expect((yield* activity.onlinePresence(ORG_ID)).idleMemberIds.sort()).toStrictEqual([
        "alice",
        "bob",
      ]);

      yield* activity.pulseOnline({ actor: bob, orgId: ORG_ID, idle: false, silent: true });

      expect((yield* activity.onlinePresence(ORG_ID)).idleMemberIds).toStrictEqual(["alice"]);
      expect(yield* runRedisCommand((redis) => redis.zcard(orgIdleRedisKey(ORG_ID)))).toBe(2);
    }).pipe(Effect.provide(ActivityTestLayer)),
  );

  it.effect("keeps an idle lease alive on the server heartbeat alone", () =>
    Effect.gen(function* () {
      const activity = yield* RealtimeActivityService;

      yield* activity.pulseOnline({ actor: aliceLaptop, orgId: ORG_ID, idle: true });
      yield* TestClock.adjust("40 seconds");
      yield* activity.pulseOnline({ actor: aliceLaptop, orgId: ORG_ID, idle: true, silent: true });
      yield* TestClock.adjust("40 seconds");

      expect(yield* activity.onlinePresence(ORG_ID)).toStrictEqual({
        memberIds: ["alice"],
        idleMemberIds: ["alice"],
      });
    }).pipe(Effect.provide(ActivityTestLayer)),
  );

  it.effect("keeps an idle member idle through the release grace", () =>
    Effect.gen(function* () {
      const activity = yield* RealtimeActivityService;

      yield* activity.pulseOnline({ actor: aliceLaptop, orgId: ORG_ID, idle: true });
      yield* activity.releaseOnline({ actor: aliceLaptop, orgId: ORG_ID });
      yield* TestClock.adjust("9 seconds");

      expect(yield* activity.onlinePresence(ORG_ID)).toStrictEqual({
        memberIds: ["alice"],
        idleMemberIds: ["alice"],
      });

      yield* TestClock.adjust("2 seconds");

      expect(yield* activity.onlinePresence(ORG_ID)).toStrictEqual({
        memberIds: [],
        idleMemberIds: [],
      });
    }).pipe(Effect.provide(ActivityTestLayer)),
  );

  it.effect("withdraws a hidden connection at once and tells watchers", () =>
    Effect.gen(function* () {
      const activity = yield* RealtimeActivityService;

      yield* activity.pulseOnline({ actor: aliceLaptop, orgId: ORG_ID, idle: true, silent: true });

      const { publications } = yield* observeRedisPublications({
        operation: activity.hideOnline({ actor: aliceLaptop, orgId: ORG_ID }),
      });

      expect(publications).toStrictEqual([
        {
          channel: orgActivityChannel(ORG_ID),
          message: JSON.stringify({ scopeKey: ONLINE_SCOPE_KEY }),
        },
      ]);
      expect(yield* activity.onlinePresence(ORG_ID)).toStrictEqual({
        memberIds: [],
        idleMemberIds: [],
      });
      expect(yield* runRedisCommand((redis) => redis.zcard(orgIdleRedisKey(ORG_ID)))).toBe(0);
    }).pipe(Effect.provide(ActivityTestLayer)),
  );
});
