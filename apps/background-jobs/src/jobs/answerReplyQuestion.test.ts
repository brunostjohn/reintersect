import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { BRUNO_MEMORY_ID, PrismaService, SANDBOX_ORG_ID } from "@reintersect/database";
import { ensureTeamHeadMany } from "@reintersect/database/turnState";
import { createUlid } from "@reintersect/database/ulid";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import {
  MeilisearchTest,
  MeilisearchTestLayer,
  PosthogTest,
  RedisTestLayer,
} from "@reintersect/effect/test";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Effect, Layer, Option, Redacted } from "effect";
import { vi } from "vitest";
import { AMBIENT_WINDOW, ambientWindowKey } from "#circleChat/ambient/window";
import { seedVoiceTurn } from "#circleChat/voice/testFixtures";
import { AnswerReplyQuestion } from "#jobs/answerReplyQuestion";
import { advanceQuietWindows } from "#lib/jobs/quietWindow";
import { MemoryFeatureGateOverride } from "#memory/flag";

const POST_ID = "reply-hint-post";
const REPLY_ID = "reply-hint-reply";
const CHAT_MESSAGE_ID = "reply-hint-chat-message";
const DECISION_ID = "reply-hint-decision";
const MEMORY_ID = "mem0replyhintdecision01";
const QUESTION = "How long is the digest window?";
const MEMORY_TEXT = "The All Hands circle digests new conversations on four hour windows.";
const MEMORY_CREATED_AT = Date.UTC(2026, 8, 12, 9);
const MILLIS_PER_SECOND = 1000;

const model = vi.hoisted(() => ({
  calls: 0,
  text: "",
  prompt: "",
  during: null as Effect.Effect<unknown, unknown, PrismaService> | null,
}));

vi.mock("#memory/extrasFlag", async () => {
  const { Effect: EffectRuntime } = await import("effect");

  return { memoryExtrasOn: () => EffectRuntime.succeed(true) };
});

vi.mock("#ai", async (importOriginal) => {
  const original = await importOriginal<typeof import("#ai")>();
  const { Effect: EffectRuntime } = await import("effect");

  return {
    ...original,
    generateText: ({ prompt }: { readonly prompt: string }) =>
      EffectRuntime.suspend(() => {
        const during = model.during ?? EffectRuntime.void;

        model.during = null;

        return during;
      }).pipe(
        EffectRuntime.zipRight(
          EffectRuntime.sync(() => {
            model.calls += 1;
            model.prompt = prompt;

            return { text: model.text };
          }),
        ),
      ),
  };
});

const testLayer = AgentMemory.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      createAllDbsLayer({ seed: true }),
      MeilisearchTestLayer,
      RedisTestLayer,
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

const seedUnfiledMessage = Effect.fn("test.seedUnfiledMessage")(function* (text: string) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostComment.create({
    data: {
      id: CHAT_MESSAGE_ID,
      teamId: ALL_HANDS_TEAM_ID,
      filing: "pending",
      authorId: BRUNO_MEMBER_ID,
      content: doc(text),
    },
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

const DESIGN_TEAM_ID = "reply-hint-design-public";
const DESIGN_POST_ID = "reply-hint-design-post";
const DESIGN_MEMORY_ID = "mem0replyhintdesign0001";
const HIDDEN_TEAM_ID = "reply-hint-hidden-private";
const HIDDEN_MEMORY_ID = "mem0replyhinthidden0001";
const ELSEWHERE_TEAM_ID = "reply-hint-sandbox-public";
const ELSEWHERE_MEMORY_ID = "mem0replyhintsandbox001";

interface CircleMemoryOptions {
  readonly id: string;
  readonly organizationId: string;
  readonly teamId: string;
  readonly text: string;
  readonly contentHash: string;
}

const circleMemory = Effect.fn("test.circleMemory")(function* ({
  id,
  organizationId,
  teamId,
  text,
  contentHash,
}: CircleMemoryOptions) {
  const db = yield* PrismaService;

  yield* db.agentMemory.create({
    data: {
      id,
      organizationId,
      scopeKind: "circle",
      scopeKey: `circle:${teamId}`,
      teamId,
      kind: "knowledge",
      text,
      salience: "core",
      contentHash,
      extractionVersion: "test",
      createdAt: new Date(MEMORY_CREATED_AT),
    },
  });
});

const seedOtherCircles = Effect.fn("test.seedOtherCircles")(function* () {
  const db = yield* PrismaService;

  yield* db.team.createMany({
    data: [
      {
        id: DESIGN_TEAM_ID,
        name: "Design",
        slug: "design",
        emoji: "🎨",
        orgId: REINTERSECT_ORG_ID,
        visibility: "public",
      },
      {
        id: HIDDEN_TEAM_ID,
        name: "Hidden",
        slug: "hidden",
        emoji: "🔒",
        orgId: REINTERSECT_ORG_ID,
        visibility: "private",
      },
      {
        id: ELSEWHERE_TEAM_ID,
        name: "Elsewhere",
        slug: "elsewhere",
        emoji: "🏝️",
        orgId: SANDBOX_ORG_ID,
        visibility: "public",
      },
    ],
  });
  yield* ensureTeamHeadMany([DESIGN_TEAM_ID, HIDDEN_TEAM_ID, ELSEWHERE_TEAM_ID]);
  yield* db.teamMember.create({
    data: { teamId: DESIGN_TEAM_ID, memberId: BRUNO_MEMBER_ID, role: "member", joinedAt: null },
  });
  yield* db.teamMessageBoardPost.create({
    data: {
      id: DESIGN_POST_ID,
      teamId: DESIGN_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      title: doc("Design digests"),
      content: doc("Design moved its digest window."),
    },
  });
  yield* circleMemory({
    id: DESIGN_MEMORY_ID,
    organizationId: REINTERSECT_ORG_ID,
    teamId: DESIGN_TEAM_ID,
    text: "The Design circle digests new conversations on six hour windows.",
    contentHash: "a1d3e5c7b9f1a3c5e7d9b1f3a5c7e9d1",
  });
  yield* db.agentMemoryProvenance.create({
    data: {
      memoryId: DESIGN_MEMORY_ID,
      sourceKind: "post",
      sourceKey: `post:${DESIGN_POST_ID}`,
      postId: DESIGN_POST_ID,
      observedAt: new Date(MEMORY_CREATED_AT),
    },
  });
  yield* circleMemory({
    id: HIDDEN_MEMORY_ID,
    organizationId: REINTERSECT_ORG_ID,
    teamId: HIDDEN_TEAM_ID,
    text: "The Hidden circle digests new conversations on two hour windows.",
    contentHash: "b2e4f6a8c0d2e4f6a8b0c2d4e6f8a0b2",
  });
  yield* circleMemory({
    id: ELSEWHERE_MEMORY_ID,
    organizationId: SANDBOX_ORG_ID,
    teamId: ELSEWHERE_TEAM_ID,
    text: "The Elsewhere circle digests new conversations on one hour windows.",
    contentHash: "c3f5a7b9d1e3f5a7c9b1d3e5f7a9c1e3",
  });
});

const hitFor = (id: string, teamId: string) => ({
  ...MEMORY_HIT,
  id,
  kind: "knowledge",
  scopeKey: `circle:${teamId}`,
});

const connectAllHands = Effect.fn("test.connectAllHands")(function* () {
  const db = yield* PrismaService;

  yield* db.teamConnection.create({
    data: {
      status: "active",
      peers: {
        create: [
          {
            kind: "reintersect",
            role: "host",
            status: "active",
            teamId: ALL_HANDS_TEAM_ID,
            organizationId: REINTERSECT_ORG_ID,
            displayName: "Reintersect",
          },
          { kind: "slack", role: "peer", status: "active", displayName: "Rocicorp" },
        ],
      },
    },
  });
});

const storedHint = Effect.fn("test.storedHint")(function* (replyId: string = REPLY_ID) {
  const db = yield* PrismaService;

  return yield* db.postReplyHint
    .findUnique({
      where: { replyId },
      select: {
        postId: true,
        status: true,
        answer: true,
        citations: true,
        promptVersion: true,
        modelId: true,
      },
    })
    .pipe(Effect.map(Option.fromNullable));
});

describe("AnswerReplyQuestion", () => {
  it.effect(
    "resolves a short follow-up using chat context in both retrieval and generation",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const meilisearch = yield* MeilisearchTest;

        yield* seedThread(doc("Digest window details"));
        yield* seedDecisionMemory();
        yield* db.teamMessageBoardPostComment.update({
          where: { id: REPLY_ID },
          data: { createdAt: new Date("2026-10-15T09:00:00Z") },
        });
        yield* db.teamMessageBoardPostComment.create({
          data: {
            id: CHAT_MESSAGE_ID,
            teamId: ALL_HANDS_TEAM_ID,
            replyToMessageId: REPLY_ID,
            authorId: BRUNO_MEMBER_ID,
            content: doc("How long is it?"),
            createdAt: new Date("2026-10-15T09:01:00Z"),
          },
        });
        model.calls = 0;
        model.text = `Digest windows are four hours [m:${MEMORY_ID}].`;
        yield* meilisearch.setSearchResponses([[MEMORY_HIT]]);

        yield* AnswerReplyQuestion.run({ replyId: CHAT_MESSAGE_ID }, Option.none());

        expect(model.calls).toBe(1);
        expect(model.prompt).toContain("Replying to:");
        expect(model.prompt).toContain("Digest window details");
        expect(model.prompt).toContain("Reply: How long is it?");
        expect(
          (yield* meilisearch.getSearchRequests).some(({ q }) =>
            q?.includes("Digest window details"),
          ),
        ).toBe(true);
        expect(Option.getOrThrow(yield* storedHint(CHAT_MESSAGE_ID)).status).toBe("answered");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "does not publish an answer without a valid retrieved citation",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        yield* seedThread(doc(QUESTION));
        yield* seedDecisionMemory();
        model.text = "Digest windows are four hours [m:invented].";
        yield* meilisearch.setSearchResponses([[MEMORY_HIT]]);

        yield* AnswerReplyQuestion.run({ replyId: REPLY_ID }, Option.none());

        expect(Option.getOrThrow(yield* storedHint())).toMatchObject({
          status: "none",
          answer: null,
          citations: [],
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "rejects the whole answer when an invented citation accompanies a valid citation",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        yield* seedThread(doc(QUESTION));
        yield* seedDecisionMemory();
        model.text = `Digest windows are four hours [m:${MEMORY_ID}] [m:invented].`;
        yield* meilisearch.setSearchResponses([[MEMORY_HIT]]);

        yield* AnswerReplyQuestion.run({ replyId: REPLY_ID }, Option.none());

        expect(Option.getOrThrow(yield* storedHint())).toMatchObject({
          status: "none",
          answer: null,
          citations: [],
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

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
          postId: POST_ID,
          status: "answered",
          answer: "Digest windows are four hours.",
          modelId: "openai/gpt-6-luna",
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
    "answers an unfiled chat message from its circle and keeps the hint off any conversation",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;
        const posthog = yield* PosthogTest;

        model.calls = 0;
        model.text = `Digest windows are four hours [m:${MEMORY_ID}].`;
        yield* seedThread(doc("Shipped"));
        yield* seedDecisionMemory();
        yield* seedUnfiledMessage(QUESTION);
        yield* meilisearch.setSearchResponses([[MEMORY_HIT]]);

        yield* AnswerReplyQuestion.run({ replyId: CHAT_MESSAGE_ID }, Option.none());

        const hint = yield* storedHint(CHAT_MESSAGE_ID);
        const filters = (yield* meilisearch.getSearchRequests).map(({ filter }) => String(filter));
        const generated = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "post_hint_generated",
        );

        expect(model.calls).toBe(1);
        expect(filters.length).toBeGreaterThan(0);
        expect(filters.every((filter) => filter.includes(`circle:${ALL_HANDS_TEAM_ID}`))).toBe(
          true,
        );
        expect(Option.getOrThrow(hint)).toMatchObject({
          postId: null,
          status: "answered",
          answer: "Digest windows are four hours.",
        });
        expect(Option.getOrThrow(hint).citations).toMatchObject([
          { kind: "decision", decisionId: DECISION_ID, postId: POST_ID },
        ]);
        expect(generated).toHaveLength(1);
        expect(generated[0]?.properties).toMatchObject({
          post_id: null,
          reply_id: CHAT_MESSAGE_ID,
          status: "answered",
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "writes nothing for an unfiled chat message that is not a question",
    () =>
      Effect.gen(function* () {
        model.calls = 0;
        model.text = "Digest windows are four hours.";
        yield* seedUnfiledMessage("Shipped the digest change");

        yield* AnswerReplyQuestion.run({ replyId: CHAT_MESSAGE_ID }, Option.none());

        expect(model.calls).toBe(0);
        expect(yield* storedHint(CHAT_MESSAGE_ID)).toStrictEqual(Option.none());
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
    "answers from another public circle's memory with a working source link, and nothing private",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        model.calls = 0;
        model.text = `Design digests on six hour windows [m:${DESIGN_MEMORY_ID}].`;
        yield* seedThread(doc(QUESTION));
        yield* seedOtherCircles();
        yield* meilisearch.setSearchResponses([
          [
            hitFor(DESIGN_MEMORY_ID, DESIGN_TEAM_ID),
            hitFor(HIDDEN_MEMORY_ID, HIDDEN_TEAM_ID),
            hitFor(ELSEWHERE_MEMORY_ID, ELSEWHERE_TEAM_ID),
          ],
        ]);

        yield* AnswerReplyQuestion.run({ replyId: REPLY_ID }, Option.none());

        const filters = (yield* meilisearch.getSearchRequests).map(({ filter }) => String(filter));
        const hint = Option.getOrThrow(yield* storedHint());

        expect(filters.length).toBeGreaterThan(0);
        expect(filters.some((filter) => filter.includes(`circle:${DESIGN_TEAM_ID}`))).toBe(true);
        expect(
          filters.some(
            (filter) =>
              filter.includes(`circle:${ALL_HANDS_TEAM_ID}`) && !filter.includes(DESIGN_TEAM_ID),
          ),
        ).toBe(true);
        expect(filters.some((filter) => filter.includes(HIDDEN_TEAM_ID))).toBe(false);
        expect(filters.some((filter) => filter.includes(ELSEWHERE_TEAM_ID))).toBe(false);
        expect(model.calls).toBe(1);
        expect(model.prompt).not.toContain(HIDDEN_MEMORY_ID);
        expect(hint.status).toBe("answered");
        expect(hint.citations).toMatchObject([
          { kind: "memory", memoryId: DESIGN_MEMORY_ID, permalink: expect.any(String) },
        ]);
        expect(JSON.stringify(hint.citations)).toContain(DESIGN_POST_ID);
        expect(JSON.stringify(hint.citations)).not.toContain(HIDDEN_MEMORY_ID);
        expect(JSON.stringify(hint.citations)).not.toContain(ELSEWHERE_MEMORY_ID);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "reads no other circle's memory when the circle is connected",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        model.calls = 0;
        model.text = `Digest windows are four hours [m:${MEMORY_ID}].`;
        yield* seedThread(doc(QUESTION));
        yield* seedDecisionMemory();
        yield* seedOtherCircles();
        yield* connectAllHands();
        yield* meilisearch.setSearchResponses([[MEMORY_HIT]]);

        yield* AnswerReplyQuestion.run({ replyId: REPLY_ID }, Option.none());

        const filters = (yield* meilisearch.getSearchRequests).map(({ filter }) => String(filter));

        expect(filters.length).toBeGreaterThan(0);
        expect(filters.every((filter) => filter.includes(`circle:${ALL_HANDS_TEAM_ID}`))).toBe(
          true,
        );
        expect(filters.some((filter) => filter.includes(DESIGN_TEAM_ID))).toBe(false);
        expect(filters.some((filter) => filter.includes("workspace:"))).toBe(false);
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

  it.effect(
    "skips the hint without asking the model while an agent turn holds the conversation",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;
        const posthog = yield* PosthogTest;

        model.calls = 0;
        model.text = `Digest windows are four hours [m:${MEMORY_ID}].`;
        yield* seedThread(doc(QUESTION));
        yield* seedDecisionMemory();
        yield* seedVoiceTurn({ id: "reply-hint-turn", postId: POST_ID, status: "acting" });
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
    "writes nothing when an agent turn takes the conversation while the hint is generated",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;
        const posthog = yield* PosthogTest;

        model.calls = 0;
        model.text = `Digest windows are four hours [m:${MEMORY_ID}].`;
        model.during = seedVoiceTurn({
          id: "reply-hint-late-turn",
          postId: POST_ID,
          status: "pending",
        });
        yield* seedThread(doc(QUESTION));
        yield* seedDecisionMemory();
        yield* meilisearch.setSearchResponses([[MEMORY_HIT]]);

        yield* AnswerReplyQuestion.run({ replyId: REPLY_ID }, Option.none());

        const generated = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "post_hint_generated",
        );

        expect(model.calls).toBe(1);
        expect(yield* storedHint()).toStrictEqual(Option.none());
        expect(generated).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

const WINDOW_OPENED_AT = Date.parse("2026-10-22T12:00:00.000Z");

const openAmbientWindow = advanceQuietWindows({
  activity: { id: createUlid(WINDOW_OPENED_AT), occurredAt: WINDOW_OPENED_AT },
  windows: [{ key: ambientWindowKey(ALL_HANDS_TEAM_ID), timing: AMBIENT_WINDOW }],
});

const answeringQuestion = (replyId: string) =>
  Effect.gen(function* () {
    const meilisearch = yield* MeilisearchTest;

    model.calls = 0;
    model.text = `Digest windows are four hours [m:${MEMORY_ID}].`;
    yield* seedDecisionMemory();
    yield* meilisearch.setSearchResponses([[MEMORY_HIT]]);
    yield* AnswerReplyQuestion.run({ replyId }, Option.none()).pipe(
      Effect.locally(MemoryFeatureGateOverride, true),
    );
  });

const generatedStatuses = Effect.flatMap(PosthogTest, ({ getCapturedEvents }) =>
  Effect.map(getCapturedEvents, (events) =>
    events
      .filter(({ event }) => event === "post_hint_generated")
      .map(({ properties }) => properties?.status),
  ),
);

describe("AnswerReplyQuestion beside proactive turns", () => {
  it.effect(
    "posts the answer at once while the circle's ambient window is open",
    () =>
      Effect.gen(function* () {
        yield* seedThread(doc(QUESTION));
        yield* openAmbientWindow;
        yield* answeringQuestion(REPLY_ID);

        expect(model.calls).toBe(1);
        expect(Option.getOrThrow(yield* storedHint())).toMatchObject({
          postId: POST_ID,
          status: "answered",
          answer: "Digest windows are four hours.",
        });
        expect(yield* generatedStatuses).toStrictEqual(["answered"]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "posts the answer while a proactive turn on the conversation is still deciding",
    () =>
      Effect.gen(function* () {
        yield* seedThread(doc(QUESTION));
        yield* seedVoiceTurn({
          id: "reply-hint-deciding-turn",
          postId: POST_ID,
          status: "pending",
          trigger: "proactive",
        });
        yield* answeringQuestion(REPLY_ID);

        expect(model.calls).toBe(1);
        expect(Option.getOrThrow(yield* storedHint()).status).toBe("answered");
        expect(yield* generatedStatuses).toStrictEqual(["answered"]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "posts the answer for a chat message that isn't in a conversation yet",
    () =>
      Effect.gen(function* () {
        yield* seedThread(doc("Shipped"));
        yield* seedUnfiledMessage(QUESTION);
        yield* openAmbientWindow;
        yield* answeringQuestion(CHAT_MESSAGE_ID);

        expect(Option.getOrThrow(yield* storedHint(CHAT_MESSAGE_ID))).toMatchObject({
          postId: null,
          status: "answered",
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "skips the hint once a proactive turn on the conversation is acting",
    () =>
      Effect.gen(function* () {
        yield* seedThread(doc(QUESTION));
        yield* seedVoiceTurn({
          id: "reply-hint-acting-turn",
          postId: POST_ID,
          status: "acting",
          trigger: "proactive",
        });
        yield* answeringQuestion(REPLY_ID);

        expect(model.calls).toBe(0);
        expect(yield* storedHint()).toStrictEqual(Option.none());
        expect(yield* generatedStatuses).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
