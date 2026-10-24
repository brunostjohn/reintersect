import type { AgentTypingTarget } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { Duration, Effect, Fiber, Layer, TestClock } from "effect";
import { CIRCLE_AGENT_ACTOR_ID } from "#schema/circleAgent";
import { RedisClientService } from "#services/redis";
import { observeRedisPublications, RedisTestLayer, runRedisCommand } from "#testFixtures/redis";
import {
  agentTypingConnectionId,
  agentTypingMember,
  chatMentionTyping,
  dropAgentTyping,
  holdAgentTyping,
  refreshAgentTyping,
} from "./typing";

const CIRCLE_KEY = "reintersect::presence::circle::{team-1}::typing";
const POST_KEY = "reintersect::presence::post::{post-1}::typing";
const ORG_CHANNEL = "reintersect::presence::org::{org-1}";
const CIRCLE_INVALIDATION = JSON.stringify({ scopeKey: "circle:team-1:typing" });
const POST_INVALIDATION = JSON.stringify({ scopeKey: "post:post-1:typing" });
const MEMBER = "reintersect:message-1";

const TARGET: AgentTypingTarget = {
  scopes: [
    { kind: "circle", teamId: "team-1" },
    { kind: "post", postId: "post-1" },
  ],
  scopeSelfId: CIRCLE_AGENT_ACTOR_ID,
  orgId: "org-1",
  connectionId: "message-1",
};

const typers = (key: string) => runRedisCommand((redis) => redis.zrange(key, 0, -1));

const typedAt = (key: string) => runRedisCommand((redis) => redis.zscore(key, MEMBER));

const unavailableRedis = (exec: () => Promise<unknown>) => {
  const pipeline = {
    zadd: () => pipeline,
    expire: () => pipeline,
    zrem: () => pipeline,
    publish: () => pipeline,
    exec,
  };

  return Layer.succeed(RedisClientService, {
    getConnection: { multi: () => pipeline },
  } as unknown as RedisClientService);
};

describe("agent typing identity", () => {
  it("types a turn under its source message, or under the turn when it has none", () => {
    expect(agentTypingConnectionId({ sourceReplyId: "message-1", turnId: "turn-1" })).toBe(
      "message-1",
    );
    expect(agentTypingConnectionId({ sourceReplyId: null, turnId: "turn-1" })).toBe("turn-1");
    expect(agentTypingMember("message-1")).toBe(MEMBER);
  });

  it("holds a chat mention on the circle chat under the id its turn will type with", () => {
    const typing = chatMentionTyping({ orgId: "org-1", teamId: "team-1", messageId: "message-1" });

    expect(typing).toStrictEqual({
      scopes: [{ kind: "circle", teamId: "team-1" }],
      scopeSelfId: CIRCLE_AGENT_ACTOR_ID,
      orgId: "org-1",
      connectionId: "message-1",
    });
    expect(typing.connectionId).toBe(
      agentTypingConnectionId({ sourceReplyId: "message-1", turnId: "turn-1" }),
    );
  });
});

describe("holdAgentTyping", () => {
  it.effect("writes the entry on every scope and announces each scope once", () =>
    Effect.gen(function* () {
      const { result, publications } = yield* observeRedisPublications({
        operation: holdAgentTyping(TARGET),
      });

      expect(result).toBe(true);
      expect(yield* typers(CIRCLE_KEY)).toStrictEqual([MEMBER]);
      expect(yield* typers(POST_KEY)).toStrictEqual([MEMBER]);
      expect(publications).toStrictEqual([
        { channel: ORG_CHANNEL, message: CIRCLE_INVALIDATION },
        { channel: ORG_CHANNEL, message: POST_INVALIDATION },
      ]);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("answers false without failing when Redis refuses the write", () =>
    Effect.gen(function* () {
      expect(yield* holdAgentTyping(TARGET)).toBe(false);
    }).pipe(Effect.provide(unavailableRedis(() => Promise.reject(new Error("Redis unavailable"))))),
  );

  it.effect("answers false after two seconds when Redis never answers", () =>
    Effect.gen(function* () {
      const held = yield* Effect.fork(holdAgentTyping(TARGET));

      yield* TestClock.adjust(Duration.seconds(2));

      expect(yield* Fiber.join(held)).toBe(false);
    }).pipe(Effect.provide(unavailableRedis(() => new Promise<never>(() => undefined)))),
  );
});

describe("refreshAgentTyping", () => {
  it.effect("moves the entry forward on every scope without announcing", () =>
    Effect.gen(function* () {
      yield* holdAgentTyping(TARGET);
      yield* TestClock.adjust(Duration.seconds(3));

      const { publications } = yield* observeRedisPublications({
        operation: refreshAgentTyping(TARGET),
      });

      expect(publications).toStrictEqual([]);
      expect(yield* typedAt(CIRCLE_KEY)).toBe("3000");
      expect(yield* typedAt(POST_KEY)).toBe("3000");
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("puts back an entry that another writer cleared", () =>
    Effect.gen(function* () {
      yield* holdAgentTyping(TARGET);
      yield* dropAgentTyping(TARGET);
      yield* refreshAgentTyping(TARGET);

      expect(yield* typers(CIRCLE_KEY)).toStrictEqual([MEMBER]);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("succeeds when Redis refuses the write", () =>
    refreshAgentTyping(TARGET).pipe(
      Effect.provide(unavailableRedis(() => Promise.reject(new Error("Redis unavailable")))),
    ),
  );
});

describe("dropAgentTyping", () => {
  it.effect("removes the entry from every scope and announces each scope once", () =>
    Effect.gen(function* () {
      yield* holdAgentTyping(TARGET);

      const { publications } = yield* observeRedisPublications({
        operation: dropAgentTyping(TARGET),
      });

      expect(yield* typers(CIRCLE_KEY)).toStrictEqual([]);
      expect(yield* typers(POST_KEY)).toStrictEqual([]);
      expect(publications).toStrictEqual([
        { channel: ORG_CHANNEL, message: CIRCLE_INVALIDATION },
        { channel: ORG_CHANNEL, message: POST_INVALIDATION },
      ]);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("leaves other connections' entries in place", () =>
    Effect.gen(function* () {
      const other = { ...TARGET, connectionId: "message-2" };

      yield* holdAgentTyping(TARGET);
      yield* holdAgentTyping(other);
      yield* dropAgentTyping(TARGET);

      expect(yield* typers(CIRCLE_KEY)).toStrictEqual([agentTypingMember("message-2")]);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("succeeds when Redis refuses the write", () =>
    dropAgentTyping(TARGET).pipe(
      Effect.provide(unavailableRedis(() => Promise.reject(new Error("Redis unavailable")))),
    ),
  );
});
