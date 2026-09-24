import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { BRUNO_MEMORY_ID, PrismaService } from "@reintersect/database";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { MeilisearchTest, MeilisearchTestLayer, PosthogTest } from "@reintersect/effect/test";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Effect, Layer, Option, Redacted } from "effect";
import { vi } from "vitest";
import { AnswerReplyQuestion } from "#jobs/answerReplyQuestion";

const POST_ID = "reply-hint-post";
const REPLY_ID = "reply-hint-reply";
const DECISION_ID = "reply-hint-decision";
const MEMORY_ID = "mem0replyhintdecision01";
const QUESTION = "How long is the digest window?";
const MEMORY_TEXT = "The All Hands circle digests new conversations on four hour windows.";
const MEMORY_CREATED_AT = Date.UTC(2026, 8, 12, 9);
const MILLIS_PER_SECOND = 1000;

const model = vi.hoisted(() => ({ calls: 0, text: "" }));

vi.mock("#memory/extrasFlag", async () => {
  const { Effect: EffectRuntime } = await import("effect");

  return { memoryExtrasOn: () => EffectRuntime.succeed(true) };
});

vi.mock("#ai", async (importOriginal) => {
  const original = await importOriginal<typeof import("#ai")>();
  const { Effect: EffectRuntime } = await import("effect");

  return {
    ...original,
    generateText: () =>
      EffectRuntime.sync(() => {
        model.calls += 1;

        return { text: model.text };
      }),
  };
});

const testLayer = AgentMemory.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      createAllDbsLayer({ seed: true }),
      MeilisearchTestLayer,
      AiObservabilityDisabled,
      OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
        Layer.provide(FetchHttpClient.layer),
      ),
    ),
  ),
);

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const MENTION_ONLY_REPLY = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "mention", attrs: { id: BRUNO_MEMBER_ID, text: "Austin Powers" } },
        { type: "text", text: " " },
        { type: "mention", attrs: { id: "member-fabia", text: "Fabia Becaus" } },
      ],
    },
  ],
};

const MEMORY_HIT = {
  id: MEMORY_ID,
  kind: "decision",
  scopeKind: "circle",
  scopeKey: `circle:${ALL_HANDS_TEAM_ID}`,
  status: "current",
  text: "Indexed copy that hydration replaces",
  createdAt: Math.floor(MEMORY_CREATED_AT / MILLIS_PER_SECOND),
  validUntil: 4_102_444_800,
  entities: [],
  salience: "core",
  lastUsedAt: 0,
  useCount: 0,
  _rankingScore: 0.9,
};

const seedThread = Effect.fn("test.seedThread")(function* (
  replyContent: ReturnType<typeof doc> | typeof MENTION_ONLY_REPLY,
) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: {
      id: POST_ID,
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      title: doc("Digest windows"),
      content: doc("We keep arguing about digest windows."),
    },
  });
  yield* db.teamMessageBoardPostComment.create({
    data: { id: REPLY_ID, postId: POST_ID, authorId: BRUNO_MEMBER_ID, content: replyContent },
  });
});

const seedDecisionMemory = Effect.fn("test.seedDecisionMemory")(function* () {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostDecisionRun.create({
    data: { id: `${DECISION_ID}-run`, postId: POST_ID, status: "published" },
  });
  yield* db.teamMessageBoardPostDecision.create({
    data: {
      id: DECISION_ID,
      postId: POST_ID,
      sourceRunId: `${DECISION_ID}-run`,
      titleText: "Digest windows are four hours",
      summaryText: MEMORY_TEXT,
      document: doc(MEMORY_TEXT),
      resolvedById: BRUNO_MEMBER_ID,
    },
  });
  yield* db.agentMemory.create({
    data: {
      id: MEMORY_ID,
      organizationId: REINTERSECT_ORG_ID,
      scopeKind: "circle",
      scopeKey: `circle:${ALL_HANDS_TEAM_ID}`,
      teamId: ALL_HANDS_TEAM_ID,
      kind: "decision",
      text: MEMORY_TEXT,
      salience: "core",
      contentHash: "f1b7c2d94a0e4f3d8c56b21a7e90d34c",
      extractionVersion: "test",
      createdAt: new Date(MEMORY_CREATED_AT),
    },
  });
  yield* db.agentMemoryProvenance.create({
    data: {
      memoryId: MEMORY_ID,
      sourceKind: "decision",
      sourceKey: `decision:${DECISION_ID}`,
      postId: POST_ID,
      decisionId: DECISION_ID,
      observedAt: new Date(MEMORY_CREATED_AT),
    },
  });
});

const storedHint = Effect.fn("test.storedHint")(function* () {
  const db = yield* PrismaService;

  return yield* db.postReplyHint
    .findUnique({
      where: { replyId: REPLY_ID },
      select: { status: true, answer: true, citations: true, promptVersion: true, modelId: true },
    })
    .pipe(Effect.map(Option.fromNullable));
});

describe("AnswerReplyQuestion", () => {
  it.effect(
    "writes an answered hint that cites the circle decision the memory came from",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;
        const posthog = yield* PosthogTest;

        model.calls = 0;
        model.text = `Digest windows are four hours [m:${MEMORY_ID}].`;
        yield* seedThread(doc(QUESTION));
        yield* seedDecisionMemory();
        yield* meilisearch.setSearchResponses([[MEMORY_HIT]]);

        yield* AnswerReplyQuestion.run({ replyId: REPLY_ID }, Option.none());

        const hint = yield* storedHint();
        const generated = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "post_hint_generated",
        );

        expect(model.calls).toBe(1);
        expect(Option.isSome(hint)).toBe(true);
        expect(Option.getOrThrow(hint)).toMatchObject({
          status: "answered",
          answer: "Digest windows are four hours.",
          modelId: "openai/gpt-5.6-luna",
        });
        expect(Option.getOrThrow(hint).citations).toMatchObject([
          {
            kind: "decision",
            decisionId: DECISION_ID,
            postId: POST_ID,
            title: "Digest windows are four hours",
          },
        ]);
        expect(generated).toHaveLength(1);
        expect(generated[0]?.properties).toMatchObject({
          post_id: POST_ID,
          reply_id: REPLY_ID,
          status: "answered",
          citation_count: 1,
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "never retrieves or cites the reply author's personal memories",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        model.calls = 0;
        model.text = `Bruno wants short answers [m:${BRUNO_MEMORY_ID}].`;
        yield* seedThread(doc(QUESTION));
        yield* seedDecisionMemory();
        yield* meilisearch.setSearchResponses([[MEMORY_HIT]]);

        yield* AnswerReplyQuestion.run({ replyId: REPLY_ID }, Option.none());

        const filters = (yield* meilisearch.getSearchRequests).map(({ filter }) => String(filter));

        expect(filters.length).toBeGreaterThan(0);
        expect(filters.every((filter) => filter.includes(`circle:${ALL_HANDS_TEAM_ID}`))).toBe(
          true,
        );
        expect(filters.some((filter) => filter.includes("member:"))).toBe(false);
        expect(Option.getOrThrow(yield* storedHint()).citations).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "writes none when the model answers NO_ANSWER",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        model.calls = 0;
        model.text = "NO_ANSWER";
        yield* seedThread(doc(QUESTION));
        yield* seedDecisionMemory();
        yield* meilisearch.setSearchResponses([[MEMORY_HIT]]);

        yield* AnswerReplyQuestion.run({ replyId: REPLY_ID }, Option.none());

        expect(model.calls).toBe(1);
        expect(Option.getOrThrow(yield* storedHint())).toMatchObject({
          status: "none",
          answer: null,
          citations: [],
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "writes none without asking the model when nothing was retrieved",
    () =>
      Effect.gen(function* () {
        model.calls = 0;
        model.text = "Digest windows are four hours.";
        yield* seedThread(doc(QUESTION));

        yield* AnswerReplyQuestion.run({ replyId: REPLY_ID }, Option.none());

        expect(model.calls).toBe(0);
        expect(Option.getOrThrow(yield* storedHint())).toMatchObject({ status: "none" });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "writes nothing for a reply that is only mention chips",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;
        const posthog = yield* PosthogTest;

        model.calls = 0;
        model.text = `Austin Powers and Fabia Becaus agreed to sell Reintersect [m:${MEMORY_ID}].`;
        yield* seedThread(MENTION_ONLY_REPLY);
        yield* seedDecisionMemory();
        yield* meilisearch.setSearchResponses([[MEMORY_HIT]]);

        yield* AnswerReplyQuestion.run({ replyId: REPLY_ID }, Option.none());

        const generated = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "post_hint_generated",
        );

        expect(model.calls).toBe(0);
        expect(yield* meilisearch.getSearchRequests).toEqual([]);
        expect(yield* storedHint()).toStrictEqual(Option.none());
        expect(generated).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "writes none without asking the model when the memories only match the people named",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        model.calls = 0;
        model.text = `Digest windows are four hours [m:${MEMORY_ID}].`;
        yield* seedThread(doc("Who owns the pricing rollout?"));
        yield* seedDecisionMemory();
        yield* meilisearch.setSearchResponses([[MEMORY_HIT]]);

        yield* AnswerReplyQuestion.run({ replyId: REPLY_ID }, Option.none());

        expect(model.calls).toBe(0);
        expect(Option.getOrThrow(yield* storedHint())).toMatchObject({
          status: "none",
          answer: null,
          citations: [],
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "writes nothing for a reply that is not a question",
    () =>
      Effect.gen(function* () {
        const posthog = yield* PosthogTest;

        model.calls = 0;
        model.text = "Digest windows are four hours.";
        yield* seedThread(doc("Shipped"));

        yield* AnswerReplyQuestion.run({ replyId: REPLY_ID }, Option.none());

        const generated = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "post_hint_generated",
        );

        expect(model.calls).toBe(0);
        expect(yield* storedHint()).toStrictEqual(Option.none());
        expect(generated).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
