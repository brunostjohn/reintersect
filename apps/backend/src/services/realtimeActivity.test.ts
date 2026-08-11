import { describe, expect, it } from "@effect/vitest";
import { memberFocusedRedisKey, messageViewingRedisKey } from "@reintersect/effect/schema";
import {
  observeRedisPublications,
  RedisContainerTestLayer,
  runRedisCommand,
} from "@reintersect/effect/test";
import { Effect, Layer, TestClock } from "effect";
import {
  orgActivityChannel,
  RealtimeActivityService,
  typingRedisKey,
  viewingRedisKey,
} from "./realtimeActivity";

const ORG_ID = "realtime-activity-service-org";
const POST_ID = "post1";

const ActivityTestLayer = RealtimeActivityService.Default.pipe(
  Layer.provideMerge(RedisContainerTestLayer),
);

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
