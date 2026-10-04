import type {
  ChannelFeatures,
  DraftCircle,
  Placement,
  PlacementOutcome,
} from "@reintersect/chat-import/grouping";
import type { SystemOneRequest } from "@reintersect/effect/services";
import type { RunEscalationOptions } from "#chatImport/grouping/escalation";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { describe, expect, it } from "@effect/vitest";
import { DraftEscalationSchema, GROUPING_PROMPT_VERSION } from "@reintersect/chat-import/grouping";
import {
  TypeSafeInvalidRequestCause,
  TypeSafeOverloadedCause,
  TypeSafeRateLimitedCause,
  TypeSafeRequestError,
  type TypeSafeUnavailableError,
} from "@reintersect/effect/errors";
import { AiObservabilityDisabled, TypeSafe } from "@reintersect/effect/services";
import { Array, Effect, Fiber, Layer, Match, Option, Order, Schema, TestClock } from "effect";
import { beforeEach, vi } from "vitest";
import { runEscalation } from "#chatImport/grouping/escalation";

const JEV_MODEL = "jev-test";

const LLM_MODEL = "test/escalation-lite";

interface GenerateObjectCall {
  readonly model: string;
  readonly prompt: string;
  readonly reasoningEffort: unknown;
  readonly observability: unknown;
}

const llm = vi.hoisted(() => ({
  fail: false,
  value: { answers: [] } as unknown,
  costUsd: null as number | null,
  calls: [] as Array<GenerateObjectCall>,
}));

vi.mock("#ai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#ai")>();
  const { Effect: EffectRuntime } = await import("effect");

  return {
    ...actual,
    generateObject: (request: GenerateObjectCall) =>
      EffectRuntime.suspend(() => {
        llm.calls.push(request);

        if (llm.fail) {
          return EffectRuntime.fail({ _tag: "MalformedOutput", message: "Expected answers" });
        }

        return EffectRuntime.succeed({ value: llm.value, usage: {}, costUsd: llm.costUsd });
      }),
  };
});

type JevFailure = TypeSafeRequestError | TypeSafeUnavailableError;

interface JevReply {
  readonly circle: string;
  readonly circleProbability: number;
  readonly kind: string;
  readonly important: number;
}

interface FakeJevOptions {
  readonly configured: boolean;
  readonly respond: (channel: string, attempt: number) => Effect.Effect<JevReply, JevFailure>;
}

const JevStateSchema = Schema.Struct({ channel: Schema.Struct({ name: Schema.String }) });

const channelOf = (request: SystemOneRequest) =>
  Schema.decodeUnknownSync(JevStateSchema)(request.state).channel.name;

const fakeJev = ({ configured, respond }: FakeJevOptions) => {
  const calls: Array<SystemOneRequest> = [];
  const attemptsFor = (channel: string) =>
    Array.filter(calls, (call) => channelOf(call) === channel).length;
  const layer = Layer.succeed(
    TypeSafe,
    TypeSafe.make({
      isConfigured: configured,
      systemOne: (request) =>
        Effect.suspend(() => {
          calls.push(request);

          return respond(channelOf(request), attemptsFor(channelOf(request)));
        }).pipe(
          Effect.map(({ circle, circleProbability, kind, important }) => ({
            model: JEV_MODEL,
            answers: {
              circle: {
                type: "choice",
                choice: circle,
                confidence: circleProbability,
                probabilities: { [circle]: circleProbability },
              },
              kind: {
                type: "choice",
                choice: kind,
                confidence: 0.7,
                probabilities: { [kind]: 0.7 },
              },
              important: { type: "noul", noul: important },
            },
            usage: { input_tokens: 40, output_tokens: 3 },
          })),
          Effect.map((result) => result as never),
        ),
    }),
  );

  return { calls, attemptsFor, layer };
};

const reply = (circle: string, important = 0.8) =>
  Effect.succeed({ circle, circleProbability: 0.9, kind: "team", important });

const requestFailure = (cause: TypeSafeRequestError["cause"]) =>
  Effect.fail(
    new TypeSafeRequestError({ message: "The TypeSafe System One request failed", cause }),
  );

const draftCircle = (key: string, name: string, description: string): DraftCircle => ({
  key,
  name,
  emoji: "🧭",
  description,
  kind: "team",
  communityIds: [],
});

const CIRCLES = [
  draftCircle("k7", "Payments", "Billing and payments work"),
  draftCircle("k9", "Mobile app", "The iOS and Android apps"),
  draftCircle("k12", "Social", "Chat, hobbies and fun"),
  draftCircle("k15", "Berlin office", "People in the Berlin office"),
];

const feature = (index: number, name: string): ChannelFeatures => ({
  index,
  channel: {
    sourceChannelId: `C${index}`,
    name,
    topic: `${name} topic`,
    purpose: `${name} purpose`,
    memberCount: 6,
    activeDaysInWindow: 3,
    isArchived: false,
    isPrivate: false,
    isGeneral: false,
    memberSourceIds: ["U1", "U2"],
    sourceCreatedAtMs: 1_700_000_000_000,
    newestMessageAtMs: 1_750_000_000_000,
    recentMessageCount: 4,
    sampledMessageCount: null,
    botMessageCount: null,
    humanAuthorCount: null,
    botNames: [],
    activityCoveredSinceMs: null,
    membersUnknown: false,
    kind: "text",
    categoryName: null,
  },
  prefix: Option.none(),
  tokens: [name],
  humanMembers: ["U1", "U2"],
  role: "graph",
  skipReason: Option.none(),
  ephemeralToken: Option.none(),
  live: true,
  activitySignal: "active",
});

const placement = (
  index: number,
  outcome: PlacementOutcome,
  circleKey: Option.Option<string>,
): Placement => ({ index, circleKey, top1: 0.4, top2: 0.3, outcome });

const OPTIONS: RunEscalationOptions = {
  workspaceName: "Acme",
  featureSet: {
    providerLabel: "Slack",
    features: [
      feature(0, "payments"),
      feature(1, "ios"),
      feature(2, "random"),
      feature(3, "berlin"),
      feature(4, "android"),
      feature(10, "billing-alerts"),
      feature(11, "launch-q4"),
      feature(12, "book-club"),
      feature(13, "design-crit"),
      feature(20, "eng"),
      feature(21, "ghost-town"),
    ],
    general: Option.none(),
    humanPeopleCount: 2,
  },
  graph: {
    nodes: [0, 1, 2, 3, 4, 10, 11, 12, 13, 20, 21],
    edges: [
      { source: 0, target: 10, weight: 0.9 },
      { source: 10, target: 1, weight: 0.5 },
      { source: 10, target: 2, weight: 0.6 },
      { source: 4, target: 10, weight: 0.3 },
      { source: 10, target: 3, weight: 0.1 },
      { source: 10, target: 11, weight: 0.8 },
      { source: 13, target: 2, weight: 0.4 },
      { source: 20, target: 0, weight: 0.9 },
    ],
  },
  circles: CIRCLES,
  seeds: new Map([
    [0, "k7"],
    [1, "k9"],
    [2, "k12"],
    [3, "k15"],
    [4, "k9"],
  ]),
  placements: [
    placement(10, "escalate", Option.some("k7")),
    placement(11, "escalate", Option.some("k9")),
    placement(12, "escalate", Option.none()),
    placement(13, "escalate", Option.some("k12")),
    placement(20, "accept", Option.some("k7")),
    placement(21, "accept", Option.some("k15")),
  ],
  classifier: "jev",
  jevModel: JEV_MODEL,
  llmModel: LLM_MODEL,
};

const AiLayer = Layer.mergeAll(
  AiObservabilityDisabled,
  Layer.succeed(OpenRouterClient.OpenRouterClient, {} as never),
);

const escalate = (options: RunEscalationOptions, typeSafe: Layer.Layer<TypeSafe>) =>
  runEscalation(options).pipe(
    Effect.map(Schema.encodeSync(DraftEscalationSchema)),
    Effect.provide(Layer.merge(AiLayer, typeSafe)),
  );

const answer = (sourceChannelId: string, circleKey: string | null) => ({
  sourceChannelId,
  circleKey,
  circleConfidence: 0.9,
  kind: "team",
  kindConfidence: 0.7,
  important: 0.8,
});

beforeEach(() => {
  llm.fail = false;
  llm.value = { answers: [] };
  llm.costUsd = null;
  llm.calls.length = 0;
});

describe("runEscalation", () => {
  it.effect("asks Jev about each escalated channel with only that channel's facts", () =>
    Effect.gen(function* () {
      const jev = fakeJev({ configured: true, respond: () => reply("k7") });

      yield* escalate(OPTIONS, jev.layer);

      const requestFor = (channel: string) =>
        Array.findFirst(jev.calls, (call) => channelOf(call) === channel).pipe(Option.getOrThrow);

      expect(Array.sort(Array.map(jev.calls, channelOf), Order.string)).toEqual([
        "billing-alerts",
        "book-club",
        "design-crit",
        "launch-q4",
      ]);
      expect(requestFor("billing-alerts").state).toEqual({
        workspace: "Acme",
        channel: {
          name: "billing-alerts",
          topic: "billing-alerts topic",
          purpose: "billing-alerts purpose",
          members: 6,
        },
        likelyCircles: ["Payments", "Mobile app", "Social"],
      });
      expect(requestFor("launch-q4").state).toMatchObject({ likelyCircles: ["Mobile app"] });
      expect(requestFor("book-club").state).toMatchObject({ likelyCircles: [] });
      expect(requestFor("design-crit").state).toMatchObject({ likelyCircles: ["Social"] });
      expect(requestFor("launch-q4").model).toBe(JEV_MODEL);
      expect(requestFor("launch-q4").questions).toMatchObject({
        circle: {
          type: "choice",
          instructions: "Which of these circles fits this Slack channel best?",
          criteria: {
            k7: "Payments: Billing and payments work",
            k9: "Mobile app: The iOS and Android apps",
            k12: "Social: Chat, hobbies and fun",
            k15: "Berlin office: People in the Berlin office",
          },
        },
        kind: { type: "choice" },
        important: { type: "noul" },
      });
      expect(requestFor("launch-q4").questions).not.toHaveProperty("circle.criteria.none");
      expect(llm.calls).toHaveLength(0);
    }),
  );

  it.effect("maps each Jev answer to the circle the channel fits best", () =>
    Effect.gen(function* () {
      const jev = fakeJev({
        configured: true,
        respond: (channel) =>
          Effect.succeed(
            channel === "launch-q4"
              ? { circle: "k12", circleProbability: 0.66, kind: "project", important: 0.2 }
              : { circle: "k9", circleProbability: 0.92, kind: "feed", important: 0.81 },
          ),
      });

      const result = yield* escalate(OPTIONS, jev.layer);

      expect(result.classifier).toBe("jev");
      expect(result.costUsd).toBe(0);
      expect(result.answers).toHaveLength(4);
      expect(result.answers[0]).toEqual({
        sourceChannelId: "C10",
        circleKey: "k9",
        circleConfidence: 0.92,
        kind: "feed",
        kindConfidence: 0.7,
        important: 0.81,
      });
      expect(result.answers[1]).toEqual({
        sourceChannelId: "C11",
        circleKey: "k12",
        circleConfidence: 0.66,
        kind: "project",
        kindConfidence: 0.7,
        important: 0.2,
      });
    }),
  );

  it.effect("retries retryable Jev failures and honours the server delay", () =>
    Effect.gen(function* () {
      const jev = fakeJev({
        configured: true,
        respond: (channel, attempt) => {
          if (channel === "billing-alerts" && attempt === 1) {
            return requestFailure(
              new TypeSafeRateLimitedCause({ retryAfterMs: Option.some(8000) }),
            );
          }

          if (channel === "launch-q4" && attempt < 3) {
            return requestFailure(new TypeSafeOverloadedCause());
          }

          return reply("k7");
        },
      });

      const fiber = yield* Effect.fork(escalate(OPTIONS, jev.layer));

      yield* TestClock.adjust("5 seconds");

      expect(jev.attemptsFor("billing-alerts")).toBe(1);
      expect(jev.attemptsFor("launch-q4")).toBe(3);

      yield* TestClock.adjust("4 seconds");

      const result = yield* Fiber.join(fiber);

      expect(jev.attemptsFor("billing-alerts")).toBe(2);
      expect(result.classifier).toBe("jev");
      expect(Array.map(result.answers, (entry) => entry.sourceChannelId)).toEqual([
        "C10",
        "C11",
        "C12",
        "C13",
      ]);
      expect(llm.calls).toHaveLength(0);
    }),
  );

  it.effect("sends a channel Jev cannot answer to the LLM fallback", () =>
    Effect.gen(function* () {
      const jev = fakeJev({
        configured: true,
        respond: (channel) =>
          channel === "design-crit"
            ? requestFailure(new TypeSafeInvalidRequestCause({ message: "Too many options" }))
            : reply("k7"),
      });

      llm.value = {
        answers: [
          { handle: "c1", circle: "k3", kind: "social", confident: true, important: false },
        ],
      };
      llm.costUsd = 0.002;

      const result = yield* escalate(OPTIONS, jev.layer);

      expect(jev.attemptsFor("design-crit")).toBe(1);
      expect(llm.calls).toHaveLength(1);
      expect(llm.calls[0]?.prompt).toContain("design-crit");
      expect(llm.calls[0]?.prompt).not.toContain("billing-alerts");
      expect(result).toEqual({
        classifier: "jev",
        answers: [
          answer("C10", "k7"),
          answer("C11", "k7"),
          answer("C12", "k7"),
          {
            sourceChannelId: "C13",
            circleKey: "k12",
            circleConfidence: 0.8,
            kind: "social",
            kindConfidence: 0.8,
            important: 0.15,
          },
        ],
        costUsd: 0.002,
      });
    }),
  );

  it.effect("uses the LLM for every channel when Jev is not configured", () =>
    Effect.gen(function* () {
      const jev = fakeJev({ configured: false, respond: () => reply("k7") });

      const result = yield* escalate(OPTIONS, jev.layer);

      expect(jev.calls).toHaveLength(0);
      expect(llm.calls).toHaveLength(1);
      expect(llm.calls[0]?.prompt).toContain("c4 | design-crit");
      expect(result).toEqual({ classifier: "llm", answers: [], costUsd: null });
    }),
  );

  it.effect("skips Jev when the LLM classifier is chosen", () =>
    Effect.gen(function* () {
      const jev = fakeJev({ configured: true, respond: () => reply("k7") });

      const result = yield* escalate({ ...OPTIONS, classifier: "llm" }, jev.layer);

      expect(jev.calls).toHaveLength(0);
      expect(llm.calls).toHaveLength(1);
      expect(result.classifier).toBe("llm");
    }),
  );

  it.effect("maps LLM handles back to channels and circles and drops unlisted circles", () =>
    Effect.gen(function* () {
      const jev = fakeJev({ configured: false, respond: () => reply("k7") });

      llm.value = {
        answers: [
          { handle: "c1", circle: "k2", kind: "team", confident: true, important: true },
          { handle: "c2", circle: "none", kind: "project", confident: false, important: true },
          { handle: "c3", circle: "k99", kind: "social", confident: true, important: true },
          { handle: "c4", circle: "k4", kind: "feed", confident: true, important: false },
          { handle: "c9", circle: "k1", kind: "team", confident: true, important: true },
          { handle: "c1", circle: "k1", kind: "social", confident: false, important: false },
        ],
      };
      llm.costUsd = 0.003;

      const result = yield* escalate(OPTIONS, jev.layer);

      expect(llm.calls[0]).toMatchObject({
        model: LLM_MODEL,
        reasoningEffort: "minimal",
        observability: {
          spanName: "slack_grouping_escalation",
          prompt: { name: "slack_grouping_escalation", version: GROUPING_PROMPT_VERSION },
        },
      });
      expect(result).toEqual({
        classifier: "llm",
        answers: [
          {
            sourceChannelId: "C10",
            circleKey: "k9",
            circleConfidence: 0.8,
            kind: "team",
            kindConfidence: 0.8,
            important: 0.85,
          },
          {
            sourceChannelId: "C13",
            circleKey: "k15",
            circleConfidence: 0.8,
            kind: "feed",
            kindConfidence: 0.8,
            important: 0.15,
          },
        ],
        costUsd: 0.003,
      });
    }),
  );

  it.effect("answers nothing instead of failing when every escalation request fails", () =>
    Effect.gen(function* () {
      const jev = fakeJev({ configured: false, respond: () => reply("k7") });

      llm.fail = true;

      const result = yield* escalate(OPTIONS, jev.layer);

      expect(llm.calls).toHaveLength(1);
      expect(result).toEqual({ classifier: "llm", answers: [], costUsd: null });
    }),
  );

  it.effect("answers nothing when Jev fails every channel and so does the LLM fallback", () =>
    Effect.gen(function* () {
      const jev = fakeJev({
        configured: true,
        respond: () => requestFailure(new TypeSafeInvalidRequestCause({ message: "Bad state" })),
      });

      llm.fail = true;

      const result = yield* escalate(OPTIONS, jev.layer);

      expect(jev.calls).toHaveLength(4);
      expect(llm.calls).toHaveLength(1);
      expect(result).toEqual({ classifier: "llm", answers: [], costUsd: null });
    }),
  );

  it.effect("keeps Jev answers when the LLM fallback fails entirely", () =>
    Effect.gen(function* () {
      const jev = fakeJev({
        configured: true,
        respond: (channel) =>
          channel === "design-crit"
            ? requestFailure(new TypeSafeInvalidRequestCause({ message: "Too many options" }))
            : reply("k7"),
      });

      llm.fail = true;

      const result = yield* escalate(OPTIONS, jev.layer);

      expect(llm.calls).toHaveLength(1);
      expect(result).toEqual({
        classifier: "jev",
        answers: [answer("C10", "k7"), answer("C11", "k7"), answer("C12", "k7")],
        costUsd: null,
      });
    }),
  );

  it.effect("sends Jev answers that do not decode to the LLM fallback", () =>
    Effect.gen(function* () {
      const jev = fakeJev({
        configured: true,
        respond: (channel) =>
          Match.value(channel).pipe(
            Match.when("design-crit", () => reply("k99")),
            Match.when("book-club", () => reply("k12", 1.4)),
            Match.orElse(() => reply("k7")),
          ),
      });

      llm.value = {
        answers: [
          { handle: "c1", circle: "k3", kind: "social", confident: true, important: false },
        ],
      };

      const result = yield* escalate(OPTIONS, jev.layer);

      expect(llm.calls).toHaveLength(1);
      expect(llm.calls[0]?.prompt).toContain("book-club");
      expect(llm.calls[0]?.prompt).toContain("design-crit");
      expect(llm.calls[0]?.prompt).not.toContain("billing-alerts");
      expect(Array.map(result.answers, (entry) => entry.sourceChannelId)).toEqual([
        "C10",
        "C11",
        "C12",
      ]);
    }),
  );

  it.effect("makes no classifier calls when nothing is escalated", () =>
    Effect.gen(function* () {
      const jev = fakeJev({ configured: true, respond: () => reply("k7") });

      const result = yield* escalate(
        {
          ...OPTIONS,
          placements: Array.filter(OPTIONS.placements, (entry) => entry.outcome !== "escalate"),
        },
        jev.layer,
      );

      expect(jev.calls).toHaveLength(0);
      expect(llm.calls).toHaveLength(0);
      expect(result).toEqual({ classifier: "jev", answers: [], costUsd: 0 });
    }),
  );

  it.effect("makes no classifier calls when there is no circle to choose from", () =>
    Effect.gen(function* () {
      const jev = fakeJev({ configured: true, respond: () => reply("k7") });

      const result = yield* escalate({ ...OPTIONS, circles: [] }, jev.layer);

      expect(jev.calls).toHaveLength(0);
      expect(llm.calls).toHaveLength(0);
      expect(result).toEqual({ classifier: "jev", answers: [], costUsd: 0 });
    }),
  );

  it.effect("drops a Jev answer of none, which is no longer a choice, to the LLM fallback", () =>
    Effect.gen(function* () {
      const jev = fakeJev({
        configured: true,
        respond: (channel) => (channel === "book-club" ? reply("none") : reply("k7")),
      });

      llm.value = {
        answers: [
          { handle: "c1", circle: "none", kind: "social", confident: true, important: false },
        ],
      };

      const result = yield* escalate(OPTIONS, jev.layer);

      expect(llm.calls).toHaveLength(1);
      expect(llm.calls[0]?.prompt).toContain("book-club");
      expect(Array.map(result.answers, (entry) => entry.sourceChannelId)).toEqual([
        "C10",
        "C11",
        "C13",
      ]);
    }),
  );
});
