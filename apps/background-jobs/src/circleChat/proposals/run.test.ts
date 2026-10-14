import type { CardModelRequest, CardModelResponse } from "#circleChat/cards/model";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, PrismaService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { PosthogTest, RedisTestLayer } from "@reintersect/effect/test";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { circleChatClientMutators, circleChatSystemMutators } from "@reintersect/zero/mutations";
import { BRUNO_CTX, createAllDbsLayer, runMutator } from "@reintersect/zero/test";
import { Effect, Layer, Option, Ref, Schema } from "effect";
import { ensureAgentActor } from "#circleAgent/actor";
import { CardTaskModel } from "#circleChat/cards/model";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { runStatusProposals } from "./run.ts";

const ANSWER = {
  proposals: [
    { label: "In review", phase: "doing", examples: ["C1", "C2", "C3"] },
    { label: "Needs design", phase: "discussing", examples: ["C1", "C9"] },
  ],
};

const stubModel = (calls: Ref.Ref<number>) =>
  Layer.succeed(
    CardTaskModel,
    new CardTaskModel({
      generate: <A, I extends Record<string, unknown>>(request: CardModelRequest<A, I>) =>
        Ref.update(calls, (count) => count + 1).pipe(
          Effect.as<CardModelResponse<A>>({
            value: Schema.decodeUnknownOption(request.schema)(ANSWER),
            costUsd: Option.some(0.002),
          }),
        ),
    }),
  );

const startConversation = Effect.fn("test.startConversation")(function* (text: string) {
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

  return postId;
});

const withCalls = <A, E, R>(test: (calls: Ref.Ref<number>) => Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const calls = yield* Ref.make(0);

    return yield* test(calls).pipe(
      Effect.provide(
        Layer.mergeAll(
          createAllDbsLayer({ seed: true }),
          RedisTestLayer,
          AiObservabilityDisabled,
          stubModel(calls),
        ),
      ),
    );
  }).pipe(Effect.locally(MemoryFeatureGateOverride, true));

describe("runStatusProposals", () => {
  it.effect(
    "proposes valid statuses, never applies them and records the outcome",
    () =>
      withCalls((calls) =>
        Effect.gen(function* () {
          const db = yield* PrismaService;
          const posthog = yield* PosthogTest;

          yield* ensureAgentActor;
          yield* Effect.forEach(
            ["Review the pricing copy", "Review the hero", "Review SSO"],
            startConversation,
          );

          const result = yield* runStatusProposals({
            teamId: ALL_HANDS_TEAM_ID,
            requestKey: "proposals-week-41",
          });
          const statuses = yield* db.circleStatus.findMany({
            where: { teamId: ALL_HANDS_TEAM_ID },
          });
          const events = yield* posthog.getCapturedEvents;

          expect(result._tag).toBe("Proposed");
          expect(statuses).toHaveLength(1);
          expect(statuses[0]).toMatchObject({
            label: "In review",
            phase: "doing",
            state: "proposed",
          });
          expect(statuses[0]?.examplePostIds).toHaveLength(3);
          expect(statuses[0]).toMatchObject({
            proposedLabel: "In review",
            requestKey: "proposals-week-41",
          });
          expect(
            yield* db.circleTaskLog.findMany({ where: { requestKey: "proposals-week-41" } }),
          ).toEqual([
            expect.objectContaining({
              task: "status_proposal",
              role: "primary",
              pass: "weekly",
              outcome: "applied",
              firstOutput: ANSWER,
              output: ANSWER,
              repaired: true,
              firstProblems: expect.arrayContaining([expect.any(String)]),
              problems: expect.arrayContaining([expect.any(String)]),
              reviewed: [expect.objectContaining({ label: "In review", phase: "doing" })],
              aliases: expect.objectContaining({ C1: expect.any(String) }),
              postIds: expect.arrayContaining([expect.any(String)]),
              costUsd: expect.closeTo(0.004),
            }),
          ]);
          expect(yield* Ref.get(calls)).toBe(2);
          expect(
            events.filter(({ event }) => event === "circle_chat_status_proposals_created"),
          ).toEqual([
            expect.objectContaining({
              properties: expect.objectContaining({ proposal_count: 1 }),
            }),
          ]);
        }),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "waits while three proposals are still unreviewed, without calling the model",
    () =>
      withCalls((calls) =>
        Effect.gen(function* () {
          const db = yield* PrismaService;

          yield* db.circleStatus.createMany({
            data: ["Blocked", "Shipping", "Parked"].map((label, position) => ({
              teamId: ALL_HANDS_TEAM_ID,
              phase: "doing" as const,
              label,
              position,
              state: "proposed" as const,
            })),
          });

          const result = yield* runStatusProposals({
            teamId: ALL_HANDS_TEAM_ID,
            requestKey: "proposals-week-42",
          });

          expect(result).toEqual({ _tag: "Skipped", reason: "proposals_pending" });
          expect(yield* Ref.get(calls)).toBe(0);
        }),
      ),
    { timeout: 60_000 },
  );
});
