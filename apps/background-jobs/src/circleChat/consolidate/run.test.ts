import type { CardModelRequest, CardModelResponse } from "#circleChat/cards/model";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, PrismaService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { circleChatClientMutators, circleChatSystemMutators } from "@reintersect/zero/mutations";
import { BRUNO_CTX, createAllDbsLayer, runMutator } from "@reintersect/zero/test";
import { Effect, Layer, Option, Schema } from "effect";
import { ensureAgentActor } from "#circleAgent/actor";
import { CardTaskModel } from "#circleChat/cards/model";
import { utcDay } from "#circleChat/periodicJobs";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { runConsolidation } from "./run.ts";

const ANSWER = { merges: [], splits: [], renames: [] };

const stubModel = Layer.succeed(
  CardTaskModel,
  new CardTaskModel({
    generate: <A, I extends Record<string, unknown>>(request: CardModelRequest<A, I>) =>
      Effect.succeed<CardModelResponse<A>>({
        value: Schema.decodeUnknownOption(request.schema)(ANSWER),
        costUsd: Option.some(0.003),
      }),
  }),
);

const fileMessage = Effect.fn("test.fileMessage")(function* (text: string) {
  const messageId = createId();
  const postId = createId();
  const createdAt = Date.now();

  yield* runMutator(circleChatClientMutators.send, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      id: messageId,
      eventId: createUlid(createdAt),
      createdAt,
      content: textDocument(text),
    },
    ctx: BRUNO_CTX,
  });
  yield* runMutator(circleChatSystemMutators.applyStructuring, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      requestKey: createId(),
      newConversations: [{ key: "N1", postId, titleText: text }],
      placements: [{ messageId, conversation: "new:N1" }],
      cardUpdates: [],
      phaseChanges: [],
    },
    ctx: BRUNO_CTX,
  });

  return { messageId, postId };
});

describe("runConsolidation", () => {
  it.effect(
    "logs the run with its input, aliases, answer and reviewed suggestions",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* ensureAgentActor;

        const first = yield* fileMessage("Review the pricing copy");
        const second = yield* fileMessage("Review the hero");
        const day = utcDay(Date.now());
        const requestKey = `consolidate-${day}`;

        const result = yield* runConsolidation({ teamId: ALL_HANDS_TEAM_ID, requestKey, day });

        expect(result).toEqual({ _tag: "Suggested", output: ANSWER });
        expect(yield* db.circleTaskLog.findMany({ where: { requestKey } })).toEqual([
          expect.objectContaining({
            task: "consolidate",
            pass: "nightly",
            day,
            outcome: "logged",
            output: ANSWER,
            firstOutput: ANSWER,
            repaired: false,
            problems: [],
            reviewed: ANSWER,
            postIds: expect.arrayContaining([first.postId, second.postId]),
            messageIds: expect.arrayContaining([first.messageId, second.messageId]),
            aliases: expect.objectContaining({
              cards: expect.objectContaining({ C1: expect.any(String) }),
              messages: expect.objectContaining({ M1: expect.any(String) }),
            }),
            costUsd: expect.closeTo(0.003),
          }),
        ]);
      }).pipe(
        Effect.provide(
          Layer.mergeAll(
            createAllDbsLayer({ seed: true }),
            RedisTestLayer,
            AiObservabilityDisabled,
            stubModel,
          ),
        ),
        Effect.locally(MemoryFeatureGateOverride, true),
      ),
    { timeout: 60_000 },
  );
});
