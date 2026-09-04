import { describe, expect, it } from "@effect/vitest";
import { Array, Context, Duration, Effect, Exit, Layer, Scope } from "effect";
import { RedisTestLayer } from "#testFixtures/redis/layer";
import { runRedisCommand } from "#testFixtures/redis/testing";
import { RECENT_ACTIVITY_CAP, RECENT_ACTIVITY_TTL, recentActivityKey } from "./schema";
import { RecentActivity } from "./service";

const MEMBER = "member-a";
const OTHER_MEMBER = "member-b";

const openService = Effect.gen(function* () {
  const scope = yield* Scope.make();
  const context = yield* Layer.build(RecentActivity.Default).pipe(Scope.extend(scope));

  return { activity: Context.get(context, RecentActivity), close: Scope.close(scope, Exit.void) };
});

const storedEntries = (memberId: string) =>
  runRedisCommand((redis) => redis.lrange(recentActivityKey(memberId), 0, -1)).pipe(
    Effect.map(Array.map((value) => JSON.parse(value) as { kind: string; at: number })),
  );

describe("RecentActivity", () => {
  it.live("writes each member's entries newest first on scope close", () =>
    Effect.gen(function* () {
      const { activity, close } = yield* openService;

      yield* activity.record(MEMBER, { kind: "postViewed", postId: "post-1" });
      yield* activity.record(MEMBER, {
        kind: "reactionGiven",
        target: { type: "post", id: "post-1" },
        emoji: "🔥",
      });
      yield* activity.record(OTHER_MEMBER, { kind: "dmViewed", memberId: MEMBER });
      yield* close;

      const stored = yield* storedEntries(MEMBER);

      expect(stored.map(({ kind }) => kind)).toStrictEqual(["reactionGiven", "postViewed"]);
      expect(stored[0]?.at).toBeGreaterThanOrEqual(stored[1]?.at ?? 0);
      expect((yield* storedEntries(OTHER_MEMBER)).map(({ kind }) => kind)).toStrictEqual([
        "dmViewed",
      ]);

      const listed = yield* activity.list(MEMBER);

      expect(listed.map(({ kind }) => kind)).toStrictEqual(["reactionGiven", "postViewed"]);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.live("caps the list and refreshes the thirty-day TTL", () =>
    Effect.gen(function* () {
      const { activity, close } = yield* openService;

      yield* Effect.forEach(Array.range(1, RECENT_ACTIVITY_CAP + 10), (index) =>
        activity.record(MEMBER, { kind: "postViewed", postId: `post-${index}` }),
      );
      yield* close;

      const stored = yield* runRedisCommand((redis) =>
        redis.lrange(recentActivityKey(MEMBER), 0, -1),
      );

      expect(stored).toHaveLength(RECENT_ACTIVITY_CAP);
      expect(JSON.parse(stored[0] ?? "{}")).toMatchObject({
        postId: `post-${RECENT_ACTIVITY_CAP + 10}`,
      });

      const ttl = yield* runRedisCommand((redis) => redis.pttl(recentActivityKey(MEMBER)));

      expect(ttl).toBeGreaterThan(Duration.toMillis(RECENT_ACTIVITY_TTL) - 5000);
      expect(ttl).toBeLessThanOrEqual(Duration.toMillis(RECENT_ACTIVITY_TTL));
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.live("flushes within the window while the service is open", () =>
    Effect.gen(function* () {
      const { activity, close } = yield* openService;

      yield* activity.record(MEMBER, { kind: "postCreated", postId: "post-1" });
      yield* Effect.sleep("1500 millis");

      expect((yield* storedEntries(MEMBER)).map(({ kind }) => kind)).toStrictEqual(["postCreated"]);

      yield* close;
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.live("skips undecodable entries and returns nothing for an unknown member", () =>
    Effect.gen(function* () {
      const { activity, close } = yield* openService;

      yield* runRedisCommand((redis) =>
        redis.rpush(
          recentActivityKey(MEMBER),
          "{not json",
          JSON.stringify({ kind: "somethingElse", at: 1 }),
          JSON.stringify({
            kind: "dmSent",
            messageId: "message-1",
            toMemberId: OTHER_MEMBER,
            at: 2,
          }),
        ),
      );

      const listed = yield* activity.list(MEMBER);

      expect(listed).toStrictEqual([
        { kind: "dmSent", messageId: "message-1", toMemberId: OTHER_MEMBER, at: 2 },
      ]);
      expect(yield* activity.list("nobody")).toStrictEqual([]);

      yield* close;
    }).pipe(Effect.provide(RedisTestLayer)),
  );
});
