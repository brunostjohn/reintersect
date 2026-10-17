import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { CONNECT_WAKE_CHANNEL } from "@reintersect/effect/services/connect";
import { observeRedisPublications } from "@reintersect/effect/test/redis";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, Exit } from "effect";
import { BRUNO_CTX, createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { circleChatServerMutators } from "#mutations/server/circleChat";

const sendChatMessage = (teamId: string) =>
  Effect.suspend(() => {
    const createdAt = Date.now();

    return runMutator(circleChatServerMutators.send, {
      args: {
        teamId,
        id: createId(),
        eventId: createUlid(createdAt),
        createdAt,
        content: textDocument("Shall we ship on Friday?"),
      },
      ctx: BRUNO_CTX,
    });
  });

const settle = Effect.forEach(Array.range(1, 20), () => Effect.yieldNow(), { discard: true });

const wakesDuring = <A, E, R>(operation: Effect.Effect<A, E, R>) =>
  Effect.map(
    observeRedisPublications({ operation: Effect.zipLeft(operation, settle) }),
    ({ result, publications }) => ({
      result,
      wakes: Array.filter(publications, ({ channel }) => channel === CONNECT_WAKE_CHANNEL),
    }),
  );

describe("the Connect wake from a committed mutation", () => {
  it.effect(
    "is published once when a chat message commits, without the clock moving",
    Effect.fn(
      function* () {
        const { wakes } = yield* wakesDuring(sendChatMessage(ALL_HANDS_TEAM_ID));

        expect(wakes).toStrictEqual([{ channel: CONNECT_WAKE_CHANNEL, message: "wake" }]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "is not published when the message is refused",
    Effect.fn(
      function* () {
        const { result, wakes } = yield* wakesDuring(
          Effect.exit(sendChatMessage("a-circle-that-does-not-exist")),
        );

        expect(Exit.isFailure(result)).toBe(true);
        expect(wakes).toStrictEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
