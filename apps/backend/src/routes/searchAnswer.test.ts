import type { Context } from "effect";
import type { MultiSearchQuery } from "meilisearch";
import { HttpServerResponse, KeyValueStore } from "@effect/platform";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { SEARCH_ANSWER_PROMPT_VERSION } from "@reintersect/agent-memory/prompts";
import { PrismaService } from "@reintersect/database";
import {
  AiObservabilityDisabled,
  MeilisearchService,
  PosthogService,
  RedisClientService,
  UserModelCredentialsProvider,
} from "@reintersect/effect/services";
import { Duration, Effect, Fiber, Layer, Stream, TestClock } from "effect";
import { vi } from "vitest";
import { CurrentPaid, Paid } from "#middleware/paid/definition";
import { searchAnswerHandler } from "#routes/searchAnswer";
import { searchAnswerStreamHandler } from "#routes/searchAnswerStream";
import { SEARCH_ANSWER_SETTLE } from "#searchAnswer/events";

const NO_CONTENT = 204;
const SSE_DATA = "data: ";
const GENERATION_DURATION_MS = 120;
const SLOW_GENERATION = Duration.minutes(3);
const MEMORY_CREATED_AT = new Date("2026-09-19T00:00:00.000Z");
const CONVERSATION_CREATED_AT = 1_780_000_000;

const state = vi.hoisted(() => ({
  extrasEnabled: true,
  routingEnabled: true,
  subscriptionRoute: true,
  generationFails: false,
  provenanceWhere: null as unknown,
  callsFilter: null as unknown,
  prompt: "",
  generationDelayMillis: 0,
  text: "Bruno owns billing [m:mem_1] [c:post_1].",
}));

vi.mock("#middleware/index", async () => {
  const [effect, paid] = await Promise.all([
    import("effect"),
    import("#middleware/paid/definition"),
  ]);

  return { CurrentPaid: paid.CurrentPaid, PaidMiddlewareLive: effect.Layer.empty };
});

vi.mock("#memoryExtrasFlag", async () => {
  const effect = await import("effect");

  return { memoryExtrasEnabled: () => effect.Effect.succeed(state.extrasEnabled) };
});

vi.mock("@reintersect/background-jobs/memory", async (importOriginal) => {
  const effect = await import("effect");
  const original = await importOriginal<typeof import("@reintersect/background-jobs/memory")>();

  class SearchAnswerGenerationFailed extends effect.Schema.TaggedError<SearchAnswerGenerationFailed>()(
    "SearchAnswerGenerationFailed",
    {},
  ) {}

  return {
    ...original,
    subscriptionRoutingEnabled: effect.Effect.suspend(() =>
      effect.Effect.succeed(state.routingEnabled),
    ),
    resolveSubscriptionRoute: () =>
      effect.Effect.succeed({
        fallbackReason: undefined,
        route: state.subscriptionRoute
          ? {
              kind: "subscription",
              model: { id: "claude-sonnet-4-5", maxOutputTokens: 1024 },
              modelProvider: "AnthropicClaudeCode",
              reasoningEffort: undefined,
              services: effect.Context.empty(),
              userId: "user_1",
            }
          : { kind: "openrouter" },
      }),
    generateSubscriptionText: ({ prompt }: { readonly prompt: string }) => {
      state.prompt = prompt;

      return state.generationFails
        ? effect.Effect.fail(new SearchAnswerGenerationFailed())
        : effect.Effect.succeed({
            text: state.text,
            usage: {},
            durationMs: GENERATION_DURATION_MS,
          }).pipe(effect.Effect.delay(state.generationDelayMillis));
    },
  };
});

const memories = [
  {
    createdAt: MEMORY_CREATED_AT,
    id: "mem_1",
    kind: "knowledge" as const,
    sources: [
      {
        kind: "conversation" as const,
        label: "Conversation: Billing handover",
        permalink: "https://example.com/chat/conv_1",
      },
    ],
    text: "Bruno owns billing.",
  },
];

const decisionProvenance = [
  {
    memoryId: "mem_1",
    decisionId: null,
    postId: "post_1",
    decision: null,
    post: { team: { slug: "engineering" } },
  },
  {
    memoryId: "mem_1",
    decisionId: "decision_1",
    postId: "post_9",
    decision: { titleText: "Billing moves to the platform circle" },
    post: { team: { slug: "engineering" } },
  },
];

const people = [
  {
    name: "Austin Powers",
    memberId: "member_2",
    member: true,
    facts: [
      {
        createdAt: MEMORY_CREATED_AT,
        id: "mem_person_1",
        kind: "work_state" as const,
        sources: [],
        text: "Austin shipped the decision map.",
      },
    ],
    relations: [{ subject: "Austin Powers", relation: "works_on", object: "Decisions" }],
  },
];

const hits = [
  {
    id: "post_post_1",
    conversationId: "post_1",
    conversationKind: "post",
    authorMemberId: "member_1",
    role: "person",
    text: "We agreed to ship the rewrite in October.",
    title: "Billing rewrite",
    createdAt: CONVERSATION_CREATED_AT,
    parentReplyId: null,
  },
];

const callHit = {
  id: "callturn_call_1_4",
  kind: "turn",
  callId: "call_1",
  postId: "post_7",
  teamSlug: "engineering",
  title: "Launch sync",
  text: "Let's move billing over in October.",
  createdAt: CONVERSATION_CREATED_AT * 1000,
  speakerName: "Ada Lovelace",
  summaryKind: null,
  segmentSeq: 4,
  messageId: null,
};

const paid = new Paid({
  paid: true,
  org: { id: "org_1", name: "Reintersect" },
  member: {
    id: "member_1",
    role: "owner",
    userId: "user_1",
    organizationId: "org_1",
    createdAt: new Date(0),
  },
  session: { userId: "user_1", activeOrganizationId: "org_1" },
  user: { id: "user_1", email: "owner@example.com" },
});

interface FixtureOptions {
  readonly calls?: ReadonlyArray<unknown>;
  readonly hits?: ReadonlyArray<unknown>;
  readonly memories?: ReadonlyArray<unknown>;
  readonly people?: ReadonlyArray<unknown>;
  readonly provenance?: ReadonlyArray<unknown>;
}

const generationServices = Layer.mergeAll(
  AiObservabilityDisabled,
  KeyValueStore.layerMemory,
  Layer.succeed(PosthogService, {} as Context.Tag.Service<typeof PosthogService>),
  Layer.succeed(RedisClientService, {} as Context.Tag.Service<typeof RedisClientService>),
  Layer.succeed(
    UserModelCredentialsProvider,
    {} as Context.Tag.Service<typeof UserModelCredentialsProvider>,
  ),
);

const fixture = (options: FixtureOptions = {}) =>
  Layer.mergeAll(
    generationServices,
    Layer.succeed(CurrentPaid, paid),
    Layer.succeed(AgentMemory, {
      retrieve: () => Effect.succeed(options.memories ?? memories),
      entities: { findPeople: () => Effect.succeed(options.people ?? []) },
    } as unknown as Context.Tag.Service<typeof AgentMemory>),
    Layer.succeed(MeilisearchService, {
      multiSearch: ({ queries }: { readonly queries: ReadonlyArray<MultiSearchQuery> }) => {
        const [query] = queries;

        if (query?.indexUid !== "calls") {
          return Effect.succeed({ results: [{ hits: options.hits ?? hits }] });
        }

        state.callsFilter = query.filter;

        return Effect.succeed({ results: [{ hits: options.calls ?? [] }] });
      },
    } as unknown as Context.Tag.Service<typeof MeilisearchService>),
    Layer.succeed(PrismaService, {
      teamMember: { findMany: () => Effect.succeed([{ teamId: "team_1" }]) },
      teamMessageBoardPost: {
        findMany: () => Effect.succeed([{ id: "post_1", team: { slug: "engineering" } }]),
      },
      agentMemoryProvenance: {
        findMany: ({ where }: { where: unknown }) => {
          state.provenanceWhere = where;

          return Effect.succeed(options.provenance ?? []);
        },
      },
    } as unknown as Context.Tag.Service<typeof PrismaService>),
  );

const answerFor = (options: FixtureOptions = {}) =>
  searchAnswerHandler({ payload: { query: "who owns billing?" } } as Parameters<
    typeof searchAnswerHandler
  >[0]).pipe(Effect.provide(fixture(options)));

const isNothingToAnswer = (response: unknown) =>
  HttpServerResponse.isServerResponse(response) && response.status === NO_CONTENT;

const streamFor = (options: FixtureOptions = {}) =>
  searchAnswerStreamHandler({ payload: { query: "who owns billing?" } } as Parameters<
    typeof searchAnswerStreamHandler
  >[0]).pipe(Effect.provide(fixture(options)));

const eventsOf = (response: unknown) =>
  HttpServerResponse.isServerResponse(response) && response.body._tag === "Stream"
    ? response.body.stream.pipe(
        Stream.decodeText(),
        Stream.mkString,
        Effect.map((text) =>
          text
            .split("\n\n")
            .flatMap((frame) =>
              frame.startsWith(SSE_DATA) ? [JSON.parse(frame.slice(SSE_DATA.length))] : [],
            ),
        ),
      )
    : Effect.succeed([]);

const settledEvents = (response: unknown, wait = SEARCH_ANSWER_SETTLE) =>
  Effect.gen(function* () {
    const fiber = yield* Effect.fork(eventsOf(response));

    yield* TestClock.adjust(wait);

    return yield* Fiber.join(fiber);
  });

const quietCases: ReadonlyArray<readonly [string, Partial<typeof state>]> = [
  ["the memory extras are off for the person", { extrasEnabled: false }],
  ["subscription routing is disabled", { routingEnabled: false }],
  ["the member has no subscription route", { subscriptionRoute: false }],
  ["the generation fails", { generationFails: true }],
  ["the model answers NO_ANSWER", { text: "NO_ANSWER" }],
];

const streamQuietCases: ReadonlyArray<readonly [string, Partial<typeof state>]> = [
  ["the memory extras are off for the person", { extrasEnabled: false }],
  ["subscription routing is disabled", { routingEnabled: false }],
  ["the member has no subscription route", { subscriptionRoute: false }],
];

describe("searchAnswer", () => {
  beforeEach(() => {
    state.extrasEnabled = true;
    state.routingEnabled = true;
    state.subscriptionRoute = true;
    state.generationFails = false;
    state.provenanceWhere = null;
    state.callsFilter = null;
    state.prompt = "";
    state.generationDelayMillis = 0;
    state.text = "Bruno owns billing [m:mem_1] [c:post_1].";
  });

  it.effect("answers with the citations the model named", () =>
    Effect.gen(function* () {
      const response = yield* answerFor();

      expect(isNothingToAnswer(response)).toBe(false);
      expect(response).toMatchObject({
        answer: "Bruno owns billing.",
        citations: [
          {
            kind: "memory",
            memoryId: "mem_1",
            text: "Bruno owns billing.",
            permalink: "https://example.com/chat/conv_1",
          },
          {
            kind: "conversation",
            conversationId: "post_1",
            title: "Billing rewrite",
            permalink: expect.stringContaining("/circles/engineering/conversation/post_1"),
            date: CONVERSATION_CREATED_AT * 1000,
          },
        ],
        latencyMs: GENERATION_DURATION_MS,
        modelProvider: "AnthropicClaudeCode",
        promptVersion: SEARCH_ANSWER_PROMPT_VERSION,
      });
    }),
  );

  it.effect("cites the decision a fact was mirrored from, in the member's circles", () =>
    Effect.gen(function* () {
      const response = yield* answerFor({ provenance: decisionProvenance });

      expect(response).toMatchObject({
        citations: [
          {
            kind: "decision",
            decisionId: "decision_1",
            postId: "post_9",
            teamSlug: "engineering",
            title: "Billing moves to the platform circle",
            permalink: expect.stringContaining("/circles/engineering/conversation/post_9"),
          },
          { kind: "conversation", conversationId: "post_1" },
        ],
      });
      expect(state.provenanceWhere).toMatchObject({
        memoryId: { in: ["mem_1"] },
        decisionId: { not: null },
        post: { teamId: { in: ["team_1"] } },
      });
    }),
  );

  it.effect("cites a call passage with the recap link, only in the member's circles", () =>
    Effect.gen(function* () {
      state.text = "Billing moves in October [c:call_1].";

      const response = yield* answerFor({ calls: [callHit], hits: [], memories: [] });

      expect(response).toMatchObject({
        answer: "Billing moves in October.",
        citations: [
          {
            kind: "conversation",
            conversationId: "call_1",
            conversationKind: "call",
            title: "Launch sync",
            permalink: expect.stringContaining(
              "/circles/engineering/conversation/post_7/call/call_1/summary?source=citation&pane=transcript&segment=4",
            ),
          },
        ],
      });
      expect(state.callsFilter).toBe('orgId = "org_1" AND circleIds IN ["team_1"]');
    }),
  );

  for (const [reason, patch] of quietCases) {
    it.effect(`stays quiet when ${reason}`, () =>
      Effect.gen(function* () {
        Object.assign(state, patch);

        expect(isNothingToAnswer(yield* answerFor())).toBe(true);
      }),
    );
  }

  it.effect("stays quiet when neither retrieval returned anything", () =>
    Effect.gen(function* () {
      expect(isNothingToAnswer(yield* answerFor({ hits: [], memories: [] }))).toBe(true);
    }),
  );

  it.effect("answers who works on something from the people the memory found", () =>
    Effect.gen(function* () {
      state.text = "Austin Powers works on Decisions [m:mem_person_1].";

      const response = yield* answerFor({ hits: [], memories: [], people });

      expect(state.prompt).toContain("People:\nAustin Powers: works on Decisions");
      expect(response).toMatchObject({
        answer: "Austin Powers works on Decisions.",
        citations: [
          {
            kind: "memory",
            memoryId: "mem_person_1",
            text: "Austin shipped the decision map.",
          },
        ],
      });
    }),
  );

  it.effect("waits for a slow model instead of cutting the answer off", () =>
    Effect.gen(function* () {
      state.generationDelayMillis = Duration.toMillis(SLOW_GENERATION);

      const fiber = yield* Effect.fork(answerFor());

      yield* TestClock.adjust(SLOW_GENERATION);
      const response = yield* Fiber.join(fiber);

      expect(response).toMatchObject({ answer: "Bruno owns billing." });
    }),
  );
});

describe("searchAnswerStream", () => {
  beforeEach(() => {
    state.extrasEnabled = true;
    state.routingEnabled = true;
    state.subscriptionRoute = true;
    state.generationFails = false;
    state.prompt = "";
    state.generationDelayMillis = 0;
    state.text = "Bruno owns billing [m:mem_1] [c:post_1].";
  });

  it.effect("says sources were found, then streams the answer", () =>
    Effect.gen(function* () {
      const response = yield* streamFor();

      expect(HttpServerResponse.isServerResponse(response)).toBe(true);
      expect(response).toMatchObject({ status: 200 });

      const events = yield* settledEvents(response);

      expect(events).toMatchObject([
        { kind: "sources" },
        {
          kind: "answer",
          answer: {
            answer: "Bruno owns billing.",
            citations: [
              { kind: "memory", memoryId: "mem_1" },
              { kind: "conversation", conversationId: "post_1" },
            ],
            latencyMs: GENERATION_DURATION_MS,
          },
        },
      ]);
    }),
  );

  it.effect("holds the model until the question has settled", () =>
    Effect.gen(function* () {
      const response = yield* streamFor();
      const fiber = yield* Effect.fork(eventsOf(response));

      yield* TestClock.adjust(Duration.subtract(SEARCH_ANSWER_SETTLE, Duration.millis(1)));

      expect(state.prompt).toBe("");

      yield* TestClock.adjust(Duration.millis(1));
      const events = yield* Fiber.join(fiber);

      expect(state.prompt).not.toBe("");
      expect(events.map(({ kind }: { kind: string }) => kind)).toEqual(["sources", "answer"]);
    }),
  );

  it.effect("never calls the model once the member types on during the hold", () =>
    Effect.gen(function* () {
      const response = yield* streamFor();
      const fiber = yield* Effect.fork(eventsOf(response));

      yield* TestClock.adjust(Duration.millis(500));
      yield* Fiber.interrupt(fiber);
      yield* TestClock.adjust(SEARCH_ANSWER_SETTLE);

      expect(state.prompt).toBe("");
    }),
  );

  it.effect("ends with none when the model has nothing to say", () =>
    Effect.gen(function* () {
      state.text = "NO_ANSWER";

      const events = yield* settledEvents(yield* streamFor());

      expect(events).toEqual([{ kind: "sources" }, { kind: "none" }]);
    }),
  );

  it.effect("ends with none when the generation fails", () =>
    Effect.gen(function* () {
      state.generationFails = true;

      const events = yield* settledEvents(yield* streamFor());

      expect(events).toEqual([{ kind: "sources" }, { kind: "none" }]);
    }),
  );

  it.effect("waits for a slow model instead of cutting the answer off", () =>
    Effect.gen(function* () {
      state.generationDelayMillis = Duration.toMillis(SLOW_GENERATION);

      const events = yield* settledEvents(
        yield* streamFor(),
        Duration.sum(SEARCH_ANSWER_SETTLE, SLOW_GENERATION),
      );

      expect(events).toMatchObject([
        { kind: "sources" },
        { kind: "answer", answer: { answer: "Bruno owns billing." } },
      ]);
    }),
  );

  for (const [reason, patch] of streamQuietCases) {
    it.effect(`answers 204 before streaming when ${reason}`, () =>
      Effect.gen(function* () {
        Object.assign(state, patch);

        expect(isNothingToAnswer(yield* streamFor())).toBe(true);
        expect(state.prompt).toBe("");
      }),
    );
  }

  it.effect("answers 204 before streaming when retrieval found nothing", () =>
    Effect.gen(function* () {
      expect(isNothingToAnswer(yield* streamFor({ hits: [], memories: [] }))).toBe(true);
    }),
  );
});
