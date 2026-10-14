import type { MessageLabel } from "@reintersect/chat-structuring/rules";
import type { PlacementRequest } from "@reintersect/chat-structuring/simulate";
import type { FrontierOptions } from "#circleChat/place/frontier";
import type { AssignModelOutput } from "#circleChat/prompts/assign";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { Array, Effect, type Schema as EffectSchema, Layer, Option, Redacted } from "effect";
import { vi } from "vitest";
import { UNPRICED_CALL_USD } from "#circleChat/constants";
import { runFrontier } from "#circleChat/place/frontier";
import { STRUCTURING_ASSIGN_PROMPT_VERSION } from "#circleChat/prompts/assign";
import { DEFAULT_TASK_ROUTES } from "#circleChat/route/config";
import { BASE_MS, candidateCard, chatMessage, minutesAfter } from "#circleChat/testFixtures";

interface MockGenerateOptions<A, I, R> {
  readonly schema: EffectSchema.Schema<A, I, R>;
  readonly prompt: string | { readonly prefix: string; readonly suffix: string };
  readonly model: string;
}

const model = vi.hoisted(() => ({
  responses: [] as unknown[],
  prompts: [] as string[],
  models: [] as string[],
}));

const MALFORMED = "malformed";

vi.mock("#ai", async () => {
  const { Effect: EffectRuntime, Schema } = await import("effect");
  const { AiError } = await import("@effect/ai");

  return {
    REASONING_EFFORTS: ["none", "minimal", "low", "medium", "high", "xhigh"],
    generateObject: <A, I, R>({ schema, prompt, model: modelId }: MockGenerateOptions<A, I, R>) => {
      const response = model.responses.shift();

      model.prompts.push(typeof prompt === "string" ? prompt : `${prompt.prefix}${prompt.suffix}`);
      model.models.push(modelId);

      if (response === "malformed") {
        return EffectRuntime.fail(
          new AiError.MalformedOutput({
            module: "LanguageModel",
            method: "generateObject",
            description: "Generated object failed to conform to provided schema",
          }),
        );
      }

      return Schema.decodeUnknown(schema)(response).pipe(
        EffectRuntime.map((value) => ({ value, usage: {}, costUsd: 0.01 })),
      );
    },
  };
});

const testLayer = Layer.mergeAll(
  AiObservabilityDisabled,
  OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
    Layer.provide(FetchHttpClient.layer),
  ),
);

const targets = [
  chatMessage({ id: "m-2", text: "dark mode for emails?", createdAt: minutesAfter(1) }),
  chatMessage({
    id: "m-3",
    authorId: "kai",
    text: "yes please",
    replyToId: "m-1",
    createdAt: minutesAfter(2),
  }),
];

const request: PlacementRequest = {
  scriptId: "team-1",
  circleId: "team-1",
  batchId: "structure-chat-place-team-1-1",
  pass: "place",
  atMs: BASE_MS + 5 * 60_000,
  targets,
  stream: [
    chatMessage({ id: "m-1", text: "pricing page friday", createdAt: minutesAfter(0) }),
    ...targets,
  ],
  lookahead: [],
  cards: [candidateCard({ id: "post-pricing", title: "Pricing page" })],
  labels: new Map<string, MessageLabel>([
    ["m-1", { conversation: "post-pricing", confidence: 0.9, provisional: false }],
  ]),
  anchors: new Map(),
};

const options = (overrides: Partial<FrontierOptions> = {}): FrontierOptions => ({
  context: {
    organizationId: "org-1",
    teamId: "team-1",
    task: "assign",
    role: "primary",
    pass: "place",
  },
  route: {
    task: "assign",
    primary: DEFAULT_TASK_ROUTES.assign,
    shadow: Option.none(),
    fallback: DEFAULT_TASK_ROUTES.assign,
  },
  reasoning: "low",
  people: {},
  statuses: Option.none(),
  privacy: false,
  promiseActs: true,
  ...overrides,
});

const respond = (...responses: ReadonlyArray<AssignModelOutput>) => {
  model.responses = [...responses];
  model.prompts = [];
  model.models = [];
};

describe("runFrontier", () => {
  it.effect("asks for placements alone when promise acts are off", () =>
    Effect.gen(function* () {
      respond({
        assignments: [
          { message: "M2", conversation: "C1", confidence: 0.8 },
          { message: "M3", conversation: "C1", confidence: 0.9 },
        ],
        newConversations: [],
      });

      const run = yield* runFrontier(request, options({ promiseActs: false }));

      expect(model.prompts[0]).not.toContain("promiseConfidence");
      expect(run.trace.promiseActs).toEqual([]);
      expect(run.call.promptVersion).toEqual(
        Option.some(`${STRUCTURING_ASSIGN_PROMPT_VERSION}-placement`),
      );
      expect(Array.map(run.result.placements, ({ conversation }) => conversation)).toEqual([
        "post-pricing",
        "post-pricing",
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("reads each target's promise act from the answer it keeps", () =>
    Effect.gen(function* () {
      respond(
        {
          assignments: [
            {
              message: "M2",
              conversation: "C1",
              confidence: 0.8,
              promise: "change",
              promiseConfidence: 0.6,
            },
          ],
          newConversations: [],
        },
        {
          assignments: [
            {
              message: "M2",
              conversation: "C1",
              confidence: 0.8,
              promise: "none",
              promiseConfidence: 0.9,
            },
            {
              message: "M3",
              conversation: "C1",
              confidence: 0.9,
              promise: "commitment",
              promiseConfidence: 0.85,
            },
            {
              message: "M1",
              conversation: "C1",
              confidence: 0.9,
              promise: "commitment",
              promiseConfidence: 0.9,
            },
          ],
          newConversations: [],
        },
      );

      const run = yield* runFrontier(request, options());

      expect(run.trace.promiseActs).toEqual([
        { messageId: "m-2", act: "none", confidence: 0.9 },
        { messageId: "m-3", act: "commitment", confidence: 0.85 },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("repairs an incomplete answer once and keeps the repaired placements", () =>
    Effect.gen(function* () {
      respond(
        {
          assignments: [
            {
              message: "M2",
              conversation: "N1",
              confidence: 0.8,
              promise: "none",
              promiseConfidence: 0.9,
            },
          ],
          newConversations: [],
        },
        {
          assignments: [
            {
              message: "M2",
              conversation: "N1",
              confidence: 0.8,
              promise: "none",
              promiseConfidence: 0.9,
            },
            {
              message: "M3",
              conversation: "C1",
              confidence: 0.9,
              promise: "none",
              promiseConfidence: 0.9,
            },
          ],
          newConversations: [{ key: "N1", titleHint: "Dark mode emails" }],
        },
      );

      const run = yield* runFrontier(request, options());

      expect(model.prompts).toHaveLength(2);
      expect(model.prompts[1]).toContain("- M3 has no placement");
      expect(
        run.result.placements.map(({ messageId, conversation }) => [messageId, conversation]),
      ).toEqual([
        ["m-2", "new:N1"],
        ["m-3", "post-pricing"],
      ]);
      expect(run.newConversations).toEqual([{ key: "N1", titleHint: "Dark mode emails" }]);
      expect(run.call.costUsd).toEqual(Option.some(0.02));
      expect(run.failedIds).toEqual([]);
      expect(run.trace.calls).toEqual([
        expect.objectContaining({
          call: "initial",
          outcome: "answered",
          answer: {
            assignments: [
              {
                message: "M2",
                conversation: "N1",
                confidence: 0.8,
                promise: "none",
                promiseConfidence: 0.9,
              },
            ],
            newConversations: [],
          },
          errors: expect.arrayContaining(["M3 has no placement"]),
          costUsd: 0.01,
        }),
        expect.objectContaining({ call: "repair", outcome: "answered", errors: [], costUsd: 0.01 }),
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("leaves a message unfiled when the repair is still wrong", () =>
    Effect.gen(function* () {
      respond(
        {
          assignments: [
            {
              message: "M2",
              conversation: "C1",
              confidence: 0.4,
              promise: "none",
              promiseConfidence: 0.9,
            },
          ],
          newConversations: [],
        },
        {
          assignments: [
            {
              message: "M2",
              conversation: "C9",
              confidence: 0.4,
              promise: "none",
              promiseConfidence: 0.9,
            },
          ],
          newConversations: [],
        },
      );

      const run = yield* runFrontier(request, options());

      expect(run.failedIds).toEqual(["m-2", "m-3"]);
      expect(run.result.placements).toEqual([]);
      expect(run.result.escalated).toEqual(["m-2", "m-3"]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect(
    "keeps an inline reply with its parent's conversation and marks low confidence provisional",
    () =>
      Effect.gen(function* () {
        respond({
          assignments: [
            {
              message: "M2",
              conversation: "C1",
              confidence: 0.5,
              promise: "none",
              promiseConfidence: 0.9,
            },
            {
              message: "M3",
              conversation: "smalltalk",
              confidence: 0.6,
              promise: "none",
              promiseConfidence: 0.9,
            },
          ],
          newConversations: [],
        });

        const run = yield* runFrontier(request, options());

        expect(model.prompts).toHaveLength(1);
        expect(run.result.placements).toMatchObject([
          { messageId: "m-2", conversation: "post-pricing", provisional: true, source: "frontier" },
          {
            messageId: "m-3",
            conversation: "post-pricing",
            confidence: 0.95,
            source: "tier0:inlineReply",
          },
        ]);
        expect(run.result.escalated).toEqual(["m-2"]);
        expect(run.trace.answers.get("m-3")).toEqual({
          conversation: "smalltalk",
          confidence: 0.6,
        });
      }).pipe(Effect.provide(testLayer)),
  );

  it.effect("falls back to OpenRouter when the trained model isn't configured", () =>
    Effect.gen(function* () {
      respond({
        assignments: [
          {
            message: "M2",
            conversation: "C1",
            confidence: 0.9,
            promise: "none",
            promiseConfidence: 0.9,
          },
          {
            message: "M3",
            conversation: "C1",
            confidence: 0.9,
            promise: "none",
            promiseConfidence: 0.9,
          },
        ],
        newConversations: [],
      });

      const run = yield* runFrontier(
        request,
        options({
          route: {
            task: "assign",
            primary: {
              provider: "reintersect-ml",
              model: "reintersect-ml/assign",
              reasoning: "low",
            },
            shadow: Option.none(),
            fallback: DEFAULT_TASK_ROUTES.assign,
          },
        }),
      );

      expect(model.models).toEqual([DEFAULT_TASK_ROUTES.assign.model]);
      expect(run.call).toMatchObject({
        provider: "openrouter",
        fallbackReason: Option.some("reintersect-ml_unavailable"),
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("adds the first answer's and its repair's cost to the run", () =>
    Effect.gen(function* () {
      respond(
        {
          assignments: [
            {
              message: "M2",
              conversation: "N1",
              confidence: 0.8,
              promise: "none",
              promiseConfidence: 0.9,
            },
          ],
          newConversations: [],
        },
        {
          assignments: [
            {
              message: "M2",
              conversation: "N1",
              confidence: 0.8,
              promise: "none",
              promiseConfidence: 0.9,
            },
            {
              message: "M3",
              conversation: "C1",
              confidence: 0.9,
              promise: "none",
              promiseConfidence: 0.9,
            },
          ],
          newConversations: [{ key: "N1", titleHint: "Dark mode emails" }],
        },
      );

      const run = yield* runFrontier(request, options());

      expect(Option.getOrElse(run.call.costUsd, () => 0)).toBeCloseTo(0.02);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("logs a malformed answer at the unpriced estimate instead of nothing", () =>
    Effect.gen(function* () {
      model.responses = [MALFORMED, MALFORMED];
      model.prompts = [];
      model.models = [];

      const run = yield* runFrontier(request, options());

      expect(model.prompts).toHaveLength(2);
      expect(run.call.costUsd).toEqual(Option.some(2 * UNPRICED_CALL_USD));
      expect(run.failedIds).toEqual(["m-2", "m-3"]);
      expect(run.trace.calls).toEqual([
        expect.objectContaining({
          call: "initial",
          outcome: "malformed",
          answer: null,
          costUsd: UNPRICED_CALL_USD,
        }),
        expect.objectContaining({
          call: "repair",
          outcome: "malformed",
          answer: null,
          costUsd: UNPRICED_CALL_USD,
        }),
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps the first answer's cost when the repair call fails", () =>
    Effect.gen(function* () {
      respond({
        assignments: [
          {
            message: "M2",
            conversation: "C1",
            confidence: 0.9,
            promise: "none",
            promiseConfidence: 0.9,
          },
        ],
        newConversations: [],
      });

      const run = yield* runFrontier(request, options());

      expect(model.prompts).toHaveLength(2);
      expect(run.call.costUsd).toEqual(Option.some(0.01));
      expect(run.trace.calls).toMatchObject([
        { call: "initial", outcome: "answered" },
        { call: "repair", outcome: "failed", answer: null, costUsd: null },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );
});
