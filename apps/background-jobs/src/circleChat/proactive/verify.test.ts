import type { CardModelRequest, CardModelResponse } from "#circleChat/cards/model";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { AgentMemory } from "@reintersect/agent-memory";
import { ALL_HANDS_TEAM_ID, PrismaService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { MeilisearchTestLayer, PosthogTest, RedisTestLayer } from "@reintersect/effect/test";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { circleChatClientMutators, circleChatSystemMutators } from "@reintersect/zero/mutations";
import { BRUNO_CTX, createAllDbsLayer, runMutator } from "@reintersect/zero/test";
import { ConfigProvider, Effect, Layer, Option, Schema, TestClock } from "effect";
import { ensureAgentActor } from "#circleAgent/actor";
import { CardTaskModel } from "#circleChat/cards/model";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { ProactiveLogOutputSchema } from "./ledger.ts";
import { verifyProactiveCandidate } from "./verify.ts";

const NOW = Date.parse("2026-10-10T12:00:00.000Z");

const DAY = 24 * 60 * 60_000;

const unusedModel = Layer.succeed(
  CardTaskModel,
  new CardTaskModel({
    generate: <A, I extends Record<string, unknown>>(_request: CardModelRequest<A, I>) =>
      Effect.succeed<CardModelResponse<A>>({ value: Option.none(), costUsd: Option.none() }),
  }),
);

const testLayer = Layer.mergeAll(
  AgentMemory.DefaultWithoutDependencies.pipe(
    Layer.provideMerge(Layer.mergeAll(createAllDbsLayer({ seed: true }), MeilisearchTestLayer)),
  ),
  RedisTestLayer,
  AiObservabilityDisabled,
  unusedModel,
);

const speakStuck = Effect.withConfigProvider(
  ConfigProvider.fromMap(new Map([["STRUCTURING_PROACTIVE_STUCK_MODE", "speak"]])).pipe(
    ConfigProvider.orElse(() => ConfigProvider.fromEnv()),
  ),
);

const stuckAgreedConversation = Effect.fn("test.stuckAgreedConversation")(function* (text: string) {
  const db = yield* PrismaService;

  const messageId = createId();
  const postId = createId();

  yield* runMutator(circleChatClientMutators.send, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      id: messageId,
      eventId: createUlid(NOW - 3 * DAY),
      createdAt: NOW - 3 * DAY,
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
  yield* db.conversationCard.update({
    where: { id: postId },
    data: {
      phase: "agreed",
      phaseChangedAt: new Date(NOW - 1.5 * DAY),
      lastMessageAt: new Date(NOW - 2 * DAY),
      agreedMessageId: messageId,
      agreedAt: new Date(NOW - 3 * DAY),
    },
  });

  return { postId, messageId };
});

const verifyStuck = (postId: string) =>
  verifyProactiveCandidate({
    teamId: ALL_HANDS_TEAM_ID,
    requestKey: `stuck-${postId}`,
    candidate: { _tag: "stuck", postId },
  });

const proactiveLog = Effect.fn("test.proactiveLog")(function* (postId: string) {
  const db = yield* PrismaService;

  const row = yield* db.cardTaskLog.findFirstOrThrow({
    where: { postId, task: "proactive", role: "primary" },
  });
  const output = yield* Schema.decodeUnknown(ProactiveLogOutputSchema)(row.output);

  return { outcome: row.outcome, output };
});

describe("verifyProactiveCandidate", () => {
  it.effect(
    "logs what it would say and posts nothing while the case is in would-speak mode",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        yield* TestClock.setTime(NOW);
        yield* ensureAgentActor;

        const { postId, messageId } = yield* stuckAgreedConversation(
          "Ship the pricing page Friday",
        );
        const result = yield* verifyStuck(postId);
        const log = yield* proactiveLog(postId);
        const events = yield* posthog.getCapturedEvents;

        expect(result).toEqual({ _tag: "Checked", verdict: "would_speak" });
        expect(log).toMatchObject({
          outcome: "logged",
          output: {
            proactiveCase: "stuck",
            verdict: "would_speak",
            mode: "would_speak",
            citations: [messageId],
          },
        });
        expect(yield* db.proactiveMessage.count({ where: { teamId: ALL_HANDS_TEAM_ID } })).toBe(0);
        expect(events.map(({ event }) => event)).not.toContain("circle_chat_proactive_posted");
      }).pipe(Effect.locally(MemoryFeatureGateOverride, true), Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "posts once in speak mode, then holds the next one to the hourly spacing",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        yield* TestClock.setTime(NOW);
        yield* ensureAgentActor;

        const first = yield* stuckAgreedConversation("Ship the pricing page Friday");
        const second = yield* stuckAgreedConversation("Move the launch email to Monday");
        const posted = yield* verifyStuck(first.postId).pipe(speakStuck);
        const held = yield* verifyStuck(second.postId).pipe(speakStuck);
        const messages = yield* db.proactiveMessage.findMany({
          where: { teamId: ALL_HANDS_TEAM_ID },
          select: { kind: true, postId: true, citations: true },
        });
        const events = yield* posthog.getCapturedEvents;

        expect(posted).toEqual({ _tag: "Checked", verdict: "posted" });
        expect(held).toEqual({ _tag: "Skipped", reason: "rate_limited_before_check" });
        expect(messages).toEqual([
          { kind: "stuck", postId: first.postId, citations: [first.messageId] },
        ]);
        expect(yield* proactiveLog(first.postId)).toMatchObject({
          outcome: "applied",
          output: { verdict: "posted", mode: "speak" },
        });
        expect(events.filter(({ event }) => event === "circle_chat_proactive_posted")).toEqual([
          expect.objectContaining({
            properties: expect.objectContaining({
              conversation_id: first.postId,
              proactive_case: "stuck",
            }),
          }),
        ]);
      }).pipe(Effect.locally(MemoryFeatureGateOverride, true), Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "stays quiet about a conversation that is still moving",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW);
        yield* ensureAgentActor;

        const { postId } = yield* stuckAgreedConversation("Ship the pricing page Friday");

        yield* db.conversationCard.update({
          where: { id: postId },
          data: { lastMessageAt: new Date(NOW - 60_000) },
        });

        const result = yield* verifyStuck(postId).pipe(speakStuck);

        expect(result).toEqual({ _tag: "Checked", verdict: "silent" });
        expect(yield* proactiveLog(postId)).toMatchObject({
          outcome: "logged",
          output: { verdict: "silent", reason: "moving" },
        });
      }).pipe(Effect.locally(MemoryFeatureGateOverride, true), Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
