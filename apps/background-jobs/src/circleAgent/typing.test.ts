import { describe, expect, it } from "@effect/vitest";
import { RedisClientService } from "@reintersect/effect/services";
import { Deferred, Duration, Effect, Exit, Fiber, Layer, Schema, TestClock } from "effect";
import { AGENT_TYPING_HEARTBEAT, agentTypingScope, withAgentTyping } from "./typing";

type RedisCommand = readonly [string, ...ReadonlyArray<string | number>];

type Transaction = ReadonlyArray<RedisCommand>;

class TurnFailed extends Schema.TaggedError<TurnFailed>()("TurnFailed", {
  message: Schema.String,
}) {}

const POST_KEY = "reintersect::presence::post::{post-1}::typing";
const REPLY_KEY = "reintersect::presence::post::{post-1}::comment::{reply-root}::typing";
const ORG_CHANNEL = "reintersect::presence::org::{org-1}";
const POST_INVALIDATION = JSON.stringify({ scopeKey: "post:post-1:typing" });
const REPLY_INVALIDATION = JSON.stringify({ scopeKey: "post:post-1:comment:reply-root:typing" });
const ENTRY = "reintersect:turn-1";
const KEY_EXPIRY_SECONDS = 20;

const POST_TYPING = {
  scope: agentTypingScope({ postId: "post-1", threadRootId: null }),
  orgId: "org-1",
  turnId: "turn-1",
};

const startTransaction = (at: number): Transaction => [
  ["zadd", POST_KEY, at, ENTRY],
  ["expire", POST_KEY, KEY_EXPIRY_SECONDS],
  ["publish", ORG_CHANNEL, POST_INVALIDATION],
];

const refreshTransaction = (at: number): Transaction => [
  ["zadd", POST_KEY, at, ENTRY],
  ["expire", POST_KEY, KEY_EXPIRY_SECONDS],
];

const STOP_TRANSACTION: Transaction = [
  ["zrem", POST_KEY, ENTRY],
  ["publish", ORG_CHANNEL, POST_INVALIDATION],
];

const isStart = (transaction: Transaction) =>
  transaction.some(([command]) => command === "zadd") &&
  transaction.some(([command]) => command === "publish");

const isStop = (transaction: Transaction) => transaction.some(([command]) => command === "zrem");

const redisFixture = (rejectWhen: (transaction: Transaction) => boolean = () => false) => {
  const transactions: Transaction[] = [];

  const multi = () => {
    const commands: RedisCommand[] = [];
    const pipeline = {
      zadd: (key: string, score: number, member: string) => {
        commands.push(["zadd", key, score, member]);
        return pipeline;
      },
      expire: (key: string, seconds: number) => {
        commands.push(["expire", key, seconds]);
        return pipeline;
      },
      publish: (channel: string, message: string) => {
        commands.push(["publish", channel, message]);
        return pipeline;
      },
      zrem: (key: string, member: string) => {
        commands.push(["zrem", key, member]);
        return pipeline;
      },
      exec: () => {
        transactions.push(commands);

        if (rejectWhen(commands)) return Promise.reject(new Error("Redis unavailable"));
        return Promise.resolve([]);
      },
    };

    return pipeline;
  };

  const layer = Layer.succeed(RedisClientService, {
    getConnection: { multi },
  } as unknown as RedisClientService);

  return { layer, transactions };
};

const typingUntilInterrupted = Effect.gen(function* () {
  const started = yield* Deferred.make<void>();

  const fiber = yield* Deferred.succeed(started, undefined).pipe(
    Effect.zipRight(Effect.never),
    withAgentTyping(POST_TYPING),
    Effect.fork,
  );

  yield* Deferred.await(started);

  return fiber;
});

describe("agentTypingScope", () => {
  it("types at the top level of a conversation when the turn has no thread", () => {
    expect(agentTypingScope({ postId: "post-1", threadRootId: null })).toStrictEqual({
      kind: "post",
      postId: "post-1",
    });
  });

  it("types inside the thread of its root reply", () => {
    expect(agentTypingScope({ postId: "post-1", threadRootId: "reply-root" })).toStrictEqual({
      kind: "reply",
      postId: "post-1",
      commentId: "reply-root",
    });
  });
});

describe("withAgentTyping", () => {
  it.effect("writes and announces the entry for a post scope before the work runs", () => {
    const redis = redisFixture();

    return Effect.gen(function* () {
      const seen = yield* Effect.sync(() => [...redis.transactions]).pipe(
        withAgentTyping(POST_TYPING),
      );

      expect(seen).toStrictEqual([startTransaction(0)]);
    }).pipe(Effect.provide(redis.layer));
  });

  it.effect("writes and announces the entry for a reply scope", () => {
    const redis = redisFixture();

    return Effect.gen(function* () {
      const seen = yield* Effect.sync(() => [...redis.transactions]).pipe(
        withAgentTyping({
          scope: agentTypingScope({ postId: "post-1", threadRootId: "reply-root" }),
          orgId: "org-1",
          turnId: "turn-1",
        }),
      );

      expect(seen).toStrictEqual([
        [
          ["zadd", REPLY_KEY, 0, ENTRY],
          ["expire", REPLY_KEY, KEY_EXPIRY_SECONDS],
          ["publish", ORG_CHANNEL, REPLY_INVALIDATION],
        ],
      ]);
      expect(redis.transactions.at(-1)).toStrictEqual([
        ["zrem", REPLY_KEY, ENTRY],
        ["publish", ORG_CHANNEL, REPLY_INVALIDATION],
      ]);
    }).pipe(Effect.provide(redis.layer));
  });

  it.effect("refreshes silently every three seconds while the work runs", () => {
    const redis = redisFixture();

    return Effect.gen(function* () {
      const fiber = yield* typingUntilInterrupted;

      expect(Duration.toMillis(AGENT_TYPING_HEARTBEAT)).toBe(3000);

      yield* TestClock.adjust(Duration.seconds(2));

      expect(redis.transactions).toStrictEqual([startTransaction(0)]);

      yield* TestClock.adjust(Duration.seconds(1));

      expect(redis.transactions).toStrictEqual([startTransaction(0), refreshTransaction(3000)]);

      yield* TestClock.adjust(Duration.seconds(6));

      expect(redis.transactions).toStrictEqual([
        startTransaction(0),
        refreshTransaction(3000),
        refreshTransaction(6000),
        refreshTransaction(9000),
      ]);

      yield* Fiber.interrupt(fiber);
    }).pipe(Effect.provide(redis.layer));
  });

  it.effect("removes and announces the entry when the work succeeds", () => {
    const redis = redisFixture();

    return Effect.gen(function* () {
      const answer = yield* Effect.succeed("answer").pipe(withAgentTyping(POST_TYPING));

      expect(answer).toBe("answer");
      expect(redis.transactions).toStrictEqual([startTransaction(0), STOP_TRANSACTION]);
    }).pipe(Effect.provide(redis.layer));
  });

  it.effect("removes the entry and passes the failure through when the work fails", () => {
    const redis = redisFixture();
    const failure = new TurnFailed({ message: "The model gave up" });

    return Effect.gen(function* () {
      const exit = yield* Effect.fail(failure).pipe(withAgentTyping(POST_TYPING), Effect.exit);

      expect(exit).toEqual(Exit.fail(failure));
      expect(redis.transactions).toStrictEqual([startTransaction(0), STOP_TRANSACTION]);
    }).pipe(Effect.provide(redis.layer));
  });

  it.effect("removes the entry when the work dies", () => {
    const redis = redisFixture();

    return Effect.gen(function* () {
      const exit = yield* Effect.dieMessage("boom").pipe(withAgentTyping(POST_TYPING), Effect.exit);

      expect(Exit.isFailure(exit)).toBe(true);
      expect(redis.transactions).toStrictEqual([startTransaction(0), STOP_TRANSACTION]);
    }).pipe(Effect.provide(redis.layer));
  });

  it.effect("removes the entry and stops refreshing when the work is interrupted", () => {
    const redis = redisFixture();

    return Effect.gen(function* () {
      const fiber = yield* typingUntilInterrupted;

      yield* TestClock.adjust(Duration.seconds(3));

      const exit = yield* Fiber.interrupt(fiber);

      expect(Exit.isInterrupted(exit)).toBe(true);
      expect(redis.transactions).toStrictEqual([
        startTransaction(0),
        refreshTransaction(3000),
        STOP_TRANSACTION,
      ]);

      yield* TestClock.adjust(Duration.seconds(12));

      expect(redis.transactions).toHaveLength(3);
    }).pipe(Effect.provide(redis.layer));
  });

  it.effect("stops refreshing once the work has ended", () => {
    const redis = redisFixture();

    return Effect.gen(function* () {
      yield* Effect.sleep(Duration.seconds(4)).pipe(withAgentTyping(POST_TYPING), Effect.fork);
      yield* TestClock.adjust(Duration.seconds(4));

      expect(redis.transactions).toStrictEqual([
        startTransaction(0),
        refreshTransaction(3000),
        STOP_TRANSACTION,
      ]);

      yield* TestClock.adjust(Duration.seconds(12));

      expect(redis.transactions).toHaveLength(3);
    }).pipe(Effect.provide(redis.layer));
  });

  it.effect("keeps refreshing after a refresh fails", () => {
    const redis = redisFixture((transaction) => !(isStart(transaction) || isStop(transaction)));

    return Effect.gen(function* () {
      const fiber = yield* typingUntilInterrupted;

      yield* TestClock.adjust(Duration.seconds(6));

      expect(redis.transactions).toStrictEqual([
        startTransaction(0),
        refreshTransaction(3000),
        refreshTransaction(6000),
      ]);

      yield* Fiber.interrupt(fiber);
    }).pipe(Effect.provide(redis.layer));
  });

  it.effect("runs the work without typing when the start write fails", () => {
    const redis = redisFixture(isStart);

    return Effect.gen(function* () {
      const answer = yield* Effect.succeed("answer").pipe(withAgentTyping(POST_TYPING));

      expect(answer).toBe("answer");
      expect(redis.transactions).toStrictEqual([startTransaction(0)]);

      const fiber = yield* typingUntilInterrupted;

      yield* TestClock.adjust(Duration.seconds(9));
      yield* Fiber.interrupt(fiber);

      expect(redis.transactions).toStrictEqual([startTransaction(0), startTransaction(0)]);
    }).pipe(Effect.provide(redis.layer));
  });

  it.effect("returns the result when the removal fails", () => {
    const redis = redisFixture(isStop);

    return Effect.gen(function* () {
      const answer = yield* Effect.succeed("answer").pipe(withAgentTyping(POST_TYPING));

      expect(answer).toBe("answer");
      expect(redis.transactions).toStrictEqual([startTransaction(0), STOP_TRANSACTION]);
    }).pipe(Effect.provide(redis.layer));
  });
});
