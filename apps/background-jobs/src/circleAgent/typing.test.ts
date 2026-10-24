import type { AgentTypingOptions } from "./typing";
import { describe, expect, it } from "@effect/vitest";
import { activityScopeKey, typingRedisKey } from "@reintersect/effect/schema";
import { chatMentionTyping } from "@reintersect/effect/services/agentTyping";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Deferred, Duration, Effect, Exit, Fiber, Layer, Option, Schema, TestClock } from "effect";
import {
  AGENT_TYPING_HEARTBEAT,
  agentTypingScope,
  agentTypingScopes,
  typingUntilHandOff,
  withAgentTyping,
  withDirectAgentTyping,
} from "./typing";

type RedisCommand = readonly [string, ...ReadonlyArray<string | number>];

type Transaction = ReadonlyArray<RedisCommand>;

class TurnFailed extends Schema.TaggedError<TurnFailed>()("TurnFailed", {
  message: Schema.String,
}) {}

const POST_KEY = "reintersect::presence::post::{post-1}::typing";
const REPLY_KEY = "reintersect::presence::post::{post-1}::comment::{reply-root}::typing";
const CIRCLE_KEY = "reintersect::presence::circle::{team-1}::typing";
const ORG_CHANNEL = "reintersect::presence::org::{org-1}";
const POST_INVALIDATION = JSON.stringify({ scopeKey: "post:post-1:typing" });
const REPLY_INVALIDATION = JSON.stringify({ scopeKey: "post:post-1:comment:reply-root:typing" });
const CIRCLE_INVALIDATION = JSON.stringify({ scopeKey: "circle:team-1:typing" });
const ENTRY = "reintersect:turn-1";
const KEY_EXPIRY_SECONDS = 20;

const POST_TYPING = {
  scopes: agentTypingScopes({ postId: "post-1", threadRootId: null, chatTeamId: Option.none() }),
  orgId: "org-1",
  connectionId: "turn-1",
};

const CHAT_TYPING = {
  scopes: agentTypingScopes({
    postId: "post-1",
    threadRootId: null,
    chatTeamId: Option.some("team-1"),
  }),
  orgId: "org-1",
  connectionId: "turn-1",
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

const typingUntilInterruptedWith = (options: AgentTypingOptions) =>
  Effect.gen(function* () {
    const started = yield* Deferred.make<void>();

    const fiber = yield* Deferred.succeed(started, undefined).pipe(
      Effect.zipRight(Effect.never),
      withAgentTyping(options),
      Effect.fork,
    );

    yield* Deferred.await(started);

    return fiber;
  });

const typingUntilInterrupted = typingUntilInterruptedWith(POST_TYPING);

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

describe("agentTypingScopes", () => {
  it("types on the circle chat and the conversation when the turn started in the chat", () => {
    expect(
      agentTypingScopes({
        postId: "post-1",
        threadRootId: null,
        chatTeamId: Option.some("team-1"),
      }),
    ).toStrictEqual([
      { kind: "circle", teamId: "team-1" },
      { kind: "post", postId: "post-1" },
    ]);
  });

  it("keeps the thread scope beside the circle chat for a threaded chat turn", () => {
    expect(
      agentTypingScopes({
        postId: "post-1",
        threadRootId: "reply-root",
        chatTeamId: Option.some("team-1"),
      }),
    ).toStrictEqual([
      { kind: "circle", teamId: "team-1" },
      { kind: "reply", postId: "post-1", commentId: "reply-root" },
    ]);
  });

  it("types only in the post or its thread when the turn started outside the chat", () => {
    expect(
      agentTypingScopes({ postId: "post-1", threadRootId: null, chatTeamId: Option.none() }),
    ).toStrictEqual([{ kind: "post", postId: "post-1" }]);
    expect(
      agentTypingScopes({
        postId: "post-1",
        threadRootId: "reply-root",
        chatTeamId: Option.none(),
      }),
    ).toStrictEqual([{ kind: "reply", postId: "post-1", commentId: "reply-root" }]);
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
          scopes: [agentTypingScope({ postId: "post-1", threadRootId: "reply-root" })],
          orgId: "org-1",
          connectionId: "turn-1",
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

const chatStartTransaction = (at: number): Transaction => [
  ["zadd", CIRCLE_KEY, at, ENTRY],
  ["expire", CIRCLE_KEY, KEY_EXPIRY_SECONDS],
  ["zadd", POST_KEY, at, ENTRY],
  ["expire", POST_KEY, KEY_EXPIRY_SECONDS],
  ["publish", ORG_CHANNEL, CIRCLE_INVALIDATION],
  ["publish", ORG_CHANNEL, POST_INVALIDATION],
];

const chatRefreshTransaction = (at: number): Transaction => [
  ["zadd", CIRCLE_KEY, at, ENTRY],
  ["expire", CIRCLE_KEY, KEY_EXPIRY_SECONDS],
  ["zadd", POST_KEY, at, ENTRY],
  ["expire", POST_KEY, KEY_EXPIRY_SECONDS],
];

const CHAT_STOP_TRANSACTION: Transaction = [
  ["zrem", CIRCLE_KEY, ENTRY],
  ["zrem", POST_KEY, ENTRY],
  ["publish", ORG_CHANNEL, CIRCLE_INVALIDATION],
  ["publish", ORG_CHANNEL, POST_INVALIDATION],
];

describe("withAgentTyping on a turn started in the chat", () => {
  it.effect("shows the agent on the circle chat and the conversation in one write", () => {
    const redis = redisFixture();

    return Effect.gen(function* () {
      const seen = yield* Effect.sync(() => [...redis.transactions]).pipe(
        withAgentTyping(CHAT_TYPING),
      );

      expect(seen).toStrictEqual([chatStartTransaction(0)]);
    }).pipe(Effect.provide(redis.layer));
  });

  it.effect("refreshes every scope together on each heartbeat", () => {
    const redis = redisFixture();

    return Effect.gen(function* () {
      const fiber = yield* typingUntilInterruptedWith(CHAT_TYPING);

      yield* TestClock.adjust(Duration.seconds(6));

      expect(redis.transactions).toStrictEqual([
        chatStartTransaction(0),
        chatRefreshTransaction(3000),
        chatRefreshTransaction(6000),
      ]);

      yield* Fiber.interrupt(fiber);
    }).pipe(Effect.provide(redis.layer));
  });

  it.effect("clears every scope in one write when the work succeeds", () => {
    const redis = redisFixture();

    return Effect.gen(function* () {
      const answer = yield* Effect.succeed("answer").pipe(withAgentTyping(CHAT_TYPING));

      expect(answer).toBe("answer");
      expect(redis.transactions).toStrictEqual([chatStartTransaction(0), CHAT_STOP_TRANSACTION]);
    }).pipe(Effect.provide(redis.layer));
  });

  it.effect("clears every scope when the work fails", () => {
    const redis = redisFixture();
    const failure = new TurnFailed({ message: "The model gave up" });

    return Effect.gen(function* () {
      const exit = yield* Effect.fail(failure).pipe(withAgentTyping(CHAT_TYPING), Effect.exit);

      expect(exit).toEqual(Exit.fail(failure));
      expect(redis.transactions).toStrictEqual([chatStartTransaction(0), CHAT_STOP_TRANSACTION]);
    }).pipe(Effect.provide(redis.layer));
  });

  it.effect("clears every scope and stops refreshing when the work is interrupted", () => {
    const redis = redisFixture();

    return Effect.gen(function* () {
      const fiber = yield* typingUntilInterruptedWith(CHAT_TYPING);

      yield* TestClock.adjust(Duration.seconds(3));
      yield* Fiber.interrupt(fiber);
      yield* TestClock.adjust(Duration.seconds(12));

      expect(redis.transactions).toStrictEqual([
        chatStartTransaction(0),
        chatRefreshTransaction(3000),
        CHAT_STOP_TRANSACTION,
      ]);
    }).pipe(Effect.provide(redis.layer));
  });
});

const MENTION_ENTRY = "reintersect:message-1";

const MENTION_TYPING = chatMentionTyping({
  orgId: "org-1",
  teamId: "team-1",
  messageId: "message-1",
});

const mentionHoldTransaction = (at: number): Transaction => [
  ["zadd", CIRCLE_KEY, at, MENTION_ENTRY],
  ["expire", CIRCLE_KEY, KEY_EXPIRY_SECONDS],
  ["publish", ORG_CHANNEL, CIRCLE_INVALIDATION],
];

const mentionRefreshTransaction = (at: number): Transaction => [
  ["zadd", CIRCLE_KEY, at, MENTION_ENTRY],
  ["expire", CIRCLE_KEY, KEY_EXPIRY_SECONDS],
];

const MENTION_DROP_TRANSACTION: Transaction = [
  ["zrem", CIRCLE_KEY, MENTION_ENTRY],
  ["publish", ORG_CHANNEL, CIRCLE_INVALIDATION],
];

describe("typingUntilHandOff", () => {
  it.effect("keeps the entry alive while the work runs, then refreshes it for the turn", () => {
    const redis = redisFixture();

    return Effect.gen(function* () {
      const decided = yield* Deferred.make<boolean>();

      const fiber = yield* Deferred.await(decided).pipe(
        typingUntilHandOff(MENTION_TYPING),
        Effect.fork,
      );

      yield* TestClock.adjust(Duration.seconds(6));
      yield* Deferred.succeed(decided, true);
      yield* Fiber.join(fiber);
      yield* TestClock.adjust(Duration.seconds(12));

      expect(redis.transactions).toStrictEqual([
        mentionHoldTransaction(0),
        mentionRefreshTransaction(3000),
        mentionRefreshTransaction(6000),
        mentionRefreshTransaction(6000),
      ]);
    }).pipe(Effect.provide(redis.layer));
  });

  it.effect("removes and announces the entry when no turn takes over", () => {
    const redis = redisFixture();

    return Effect.gen(function* () {
      const handedOff = yield* Effect.succeed(false).pipe(typingUntilHandOff(MENTION_TYPING));

      expect(handedOff).toBe(false);
      expect(redis.transactions).toStrictEqual([
        mentionHoldTransaction(0),
        MENTION_DROP_TRANSACTION,
      ]);
    }).pipe(Effect.provide(redis.layer));
  });

  it.effect("leaves the entry to its TTL for the retry when the work fails", () => {
    const redis = redisFixture();
    const failure = new TurnFailed({ message: "The placement changed" });

    return Effect.gen(function* () {
      const exit = yield* Effect.fail(failure).pipe(
        typingUntilHandOff(MENTION_TYPING),
        Effect.exit,
      );

      yield* TestClock.adjust(Duration.seconds(12));

      expect(exit).toEqual(Exit.fail(failure));
      expect(redis.transactions).toStrictEqual([mentionHoldTransaction(0)]);
    }).pipe(Effect.provide(redis.layer));
  });

  it.effect("still clears the entry when the first write failed", () => {
    const redis = redisFixture(isStart);

    return Effect.gen(function* () {
      yield* Effect.succeed(false).pipe(typingUntilHandOff(MENTION_TYPING));
      yield* TestClock.adjust(Duration.seconds(6));

      expect(redis.transactions).toStrictEqual([
        mentionHoldTransaction(0),
        MENTION_DROP_TRANSACTION,
      ]);
    }).pipe(Effect.provide(redis.layer));
  });
});

const DM_KEY = "reintersect::presence::messages::dm::{member-ana}:{member-kai}::typing";
const DM_INVALIDATION = JSON.stringify({ scopeKey: "messages:dm:member-ana:member-kai:typing" });

describe("withDirectAgentTyping", () => {
  it.effect("types as Reintersect on the key both people in the DM watch", () => {
    const redis = redisFixture();

    return Effect.gen(function* () {
      yield* Effect.void.pipe(
        withDirectAgentTyping({
          memberIds: ["member-kai", "member-ana"],
          orgId: "org-1",
          turnId: "turn-1",
        }),
      );

      expect(redis.transactions).toStrictEqual([
        [
          ["zadd", DM_KEY, 0, ENTRY],
          ["expire", DM_KEY, KEY_EXPIRY_SECONDS],
          ["publish", ORG_CHANNEL, DM_INVALIDATION],
        ],
        [
          ["zrem", DM_KEY, ENTRY],
          ["publish", ORG_CHANNEL, DM_INVALIDATION],
        ],
      ]);
    }).pipe(Effect.provide(redis.layer));
  });

  it("uses the key and scope key each participant resolves for the other", () => {
    const asAna = { kind: "message", memberId: "member-kai" } as const;
    const asKai = { kind: "message", memberId: "member-ana" } as const;

    expect(typingRedisKey(asAna, "member-ana")).toBe(DM_KEY);
    expect(typingRedisKey(asKai, "member-kai")).toBe(DM_KEY);
    expect(JSON.stringify({ scopeKey: activityScopeKey(asAna, "member-ana") })).toBe(
      DM_INVALIDATION,
    );
    expect(JSON.stringify({ scopeKey: activityScopeKey(asKai, "member-kai") })).toBe(
      DM_INVALIDATION,
    );
  });
});
