import type { LanguageModelV4CallOptions, LanguageModelV4StreamPart } from "@ai-sdk/provider";
import type { ModelDetails } from "@reintersect/effect/schema";
import type { MemorySubscriptionServices } from "#memory/types";
import type { CircleAgentModelRoute } from "./loopTypes";
import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { ModelProvider, PrismaService } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services";
import {
  AiObservabilityTestLayer,
  PosthogTest,
  UserModelCredentialsTestLayer,
} from "@reintersect/effect/test";
import { APICallError, jsonSchema, simulateReadableStream, tool } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { Array, Duration, Effect, Fiber, Layer, Option, TestClock } from "effect";
import { vi } from "vitest";
import {
  CIRCLE_AGENT_ANSWER_FROM_STEP,
  CIRCLE_AGENT_LOOP_TIMEOUT,
  CIRCLE_AGENT_MAX_STEPS,
} from "./bounds";
import { CircleAgentChoice, makeOutcomeTools, outcomeToolNames } from "./outcomeTools";
import { CIRCLE_AGENT_PROMPT_VERSION } from "./prompt";

const stub = vi.hoisted(() => ({
  model: undefined as unknown,
  codexOptions: [] as unknown[],
}));

vi.mock("@reintersect/effect/ai", async (importOriginal) => {
  const original = await importOriginal<typeof import("@reintersect/effect/ai")>();
  const { Effect: EffectRuntime } = await import("effect");

  return {
    ...original,
    createCodex: (_userId: string, options: unknown) =>
      EffectRuntime.sync(() => {
        stub.codexOptions.push(options);

        return () => stub.model;
      }),
    createClaudeCode: () => EffectRuntime.sync(() => () => stub.model),
  };
});

const { runCircleAgentLoop, runCircleAgentOutcomeLoop } = await import("./loop");

const USER_ID = "circle-agent-loop-user";
const INSTRUCTIONS = "You are Reintersect, answering inside a circle conversation.";
const MESSAGE = "Can someone summarise where the launch plan landed?";
const FAILED_AT = new Date("2026-09-20T09:00:00.000Z");

const CODEX_MODEL: ModelDetails = {
  provider: "OpenAICodex",
  id: "gpt-5.6-luna",
  displayName: "GPT-5.6-Luna",
  maxOutputTokens: 32_000,
  reasoningEfforts: ["low", "medium", "high"],
};

const CLAUDE_MODEL: ModelDetails = {
  provider: "AnthropicClaudeCode",
  id: "claude-sonnet-5",
  displayName: "Claude Sonnet 5",
  maxOutputTokens: 32_000,
  reasoningEfforts: ["low", "medium", "high"],
};

const USAGE = {
  inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 4, text: 4, reasoning: 0 },
};

const STREAM_START: LanguageModelV4StreamPart = { type: "stream-start", warnings: [] };

const FINISH_WITH_TOOLS: LanguageModelV4StreamPart = {
  type: "finish",
  usage: USAGE,
  finishReason: { unified: "tool-calls", raw: "tool_calls" },
};

const toolCall = (toolName: string, input: object = {}): LanguageModelV4StreamPart => ({
  type: "tool-call",
  toolCallId: `call-${toolName}-${JSON.stringify(input).length}`,
  toolName,
  input: JSON.stringify(input),
});

const toolCallStep = (
  toolName: string,
  input: object = {},
): ReadonlyArray<LanguageModelV4StreamPart> => [toolCall(toolName, input), FINISH_WITH_TOOLS];

type ScriptedStep = ReadonlyArray<LanguageModelV4StreamPart> | "hang" | Error;

interface ScriptedModelOptions {
  readonly script: ReadonlyArray<ScriptedStep>;
  readonly calls: LanguageModelV4CallOptions[];
}

const scriptedModel = ({ script, calls }: ScriptedModelOptions) =>
  new MockLanguageModelV4({
    provider: "openai.responses",
    modelId: CODEX_MODEL.id,
    doStream: (options: LanguageModelV4CallOptions) => {
      calls.push(options);

      const step = script[calls.length - 1] ?? script.at(-1) ?? "hang";

      if (step === "hang") return new Promise(() => {});
      if (step instanceof Error) return Promise.reject(step);

      return Promise.resolve({
        stream: simulateReadableStream({ chunks: [STREAM_START, ...step] }),
      });
    },
  });

const useModel = (options: ScriptedModelOptions) =>
  Effect.sync(() => {
    stub.model = scriptedModel(options);
    stub.codexOptions.length = 0;
  });

const executed: string[] = [];

const recordingTool = (name: string, output: object = { ok: true }) =>
  tool({
    inputSchema: jsonSchema({ type: "object" }),
    execute: () => {
      executed.push(name);

      return Promise.resolve(output);
    },
  });

const LOOKUP = recordingTool("Lookup");

const TOOLS = {
  Lookup: LOOKUP,
  Reply: recordingTool("Reply", { recorded: true, message: "Recorded." }),
  Explode: tool({
    inputSchema: jsonSchema({ type: "object" }),
    execute: (): Promise<{ readonly ok: boolean }> =>
      Promise.reject(new Error("the lookup tool exploded")),
  }),
};

const STOP_TOOL_NAMES = ["Reply"];

const ServicesLayer = Layer.mergeAll(
  Layer.succeed(RedisClientService, {} as never),
  KeyValueStore.layerMemory,
  UserModelCredentialsTestLayer,
);

interface RouteOptions {
  readonly model: ModelDetails;
  readonly modelProvider: ModelProvider;
}

const IMAGE = {
  assetId: "asset-1",
  image: new Uint8Array([137, 80, 78, 71]),
  mediaType: "image/png",
};

const makeRoute = ({ model, modelProvider }: RouteOptions) =>
  Effect.gen(function* () {
    const services = yield* Effect.context<MemorySubscriptionServices>();

    return {
      kind: "subscription",
      model,
      modelProvider,
      reasoningEffort: "low",
      services,
      userId: USER_ID,
    } satisfies CircleAgentModelRoute;
  }).pipe(Effect.provide(ServicesLayer));

const CODEX_ROUTE = { model: CODEX_MODEL, modelProvider: ModelProvider.OpenAICodex };

const loopLayer = (refreshFailedAt: ReadonlyArray<Date | null> = []) =>
  Layer.merge(
    AiObservabilityTestLayer,
    Layer.succeed(PrismaService, {
      thirdPartyModelAuth: {
        findMany: () =>
          Effect.succeed(refreshFailedAt.map((failedAt) => ({ refreshFailedAt: failedAt }))),
      },
    } as never),
  );

const runLoop = (routeOptions: RouteOptions = CODEX_ROUTE) =>
  Effect.gen(function* () {
    const route = yield* makeRoute(routeOptions);

    executed.length = 0;

    return yield* runCircleAgentLoop({
      route,
      instructions: INSTRUCTIONS,
      message: MESSAGE,
      images: [IMAGE],
      tools: TOOLS,
      stopToolNames: STOP_TOOL_NAMES,
    });
  });

const overloaded = () =>
  new APICallError({
    message: "The model is at capacity.",
    url: "https://example.invalid/v1/responses",
    requestBodyValues: {},
    statusCode: 503,
  });

const advanceUntil = (done: () => boolean) =>
  TestClock.adjust(Duration.millis(250)).pipe(
    Effect.zipRight(Effect.promise(() => new Promise((resolve) => setTimeout(resolve, 10)))),
    Effect.repeat({ until: () => done() }),
  );

const promptText = (call: LanguageModelV4CallOptions | undefined) =>
  JSON.stringify(call?.prompt ?? []);

describe("runCircleAgentLoop", () => {
  it.effect("stops as soon as a stop tool is called", () =>
    Effect.gen(function* () {
      const calls: LanguageModelV4CallOptions[] = [];

      yield* useModel({
        calls,
        script: [toolCallStep("Lookup"), toolCallStep("Reply"), toolCallStep("Lookup")],
      });

      const result = yield* runLoop();

      expect(result).toStrictEqual({
        steps: 2,
        toolCalls: 2,
        exhausted: false,
        modelProvider: ModelProvider.OpenAICodex,
      });
      expect(calls).toHaveLength(2);
      expect(executed).toStrictEqual(["Lookup", "Reply"]);
    }).pipe(Effect.provide(loopLayer())),
  );

  it.effect("sends Codex instructions through the adapter and keeps history inline", () =>
    Effect.gen(function* () {
      const calls: LanguageModelV4CallOptions[] = [];

      yield* useModel({ calls, script: [toolCallStep("Reply")] });

      yield* runLoop();

      expect(stub.codexOptions[0]).toMatchObject({ instructions: INSTRUCTIONS });
      expect(promptText(calls[0])).not.toContain(INSTRUCTIONS);
      expect(promptText(calls[0])).toContain(MESSAGE);
      expect(calls[0]?.providerOptions?.openai).toMatchObject({ store: false });
    }).pipe(Effect.provide(loopLayer())),
  );

  it.effect("sends Claude instructions as the system prompt", () =>
    Effect.gen(function* () {
      const calls: LanguageModelV4CallOptions[] = [];

      yield* useModel({ calls, script: [toolCallStep("Reply")] });

      const result = yield* runLoop({
        model: CLAUDE_MODEL,
        modelProvider: ModelProvider.AnthropicClaudeCode,
      });

      expect(result).toMatchObject({ steps: 1, exhausted: false });
      expect(calls[0]?.prompt[0]).toMatchObject({ role: "system", content: INSTRUCTIONS });
    }).pipe(Effect.provide(loopLayer())),
  );

  it.effect("requires a tool call on every step for Codex and Claude", () =>
    Effect.gen(function* () {
      const toolChoices = yield* Effect.forEach(
        [CODEX_ROUTE, { model: CLAUDE_MODEL, modelProvider: ModelProvider.AnthropicClaudeCode }],
        (route) =>
          Effect.gen(function* () {
            const calls: LanguageModelV4CallOptions[] = [];

            yield* useModel({ calls, script: [toolCallStep("Lookup"), toolCallStep("Reply")] });

            yield* runLoop(route);

            return calls.map(({ toolChoice }) => toolChoice);
          }),
      );

      expect(toolChoices).toStrictEqual([
        [{ type: "required" }, { type: "required" }],
        [{ type: "required" }, { type: "required" }],
      ]);
    }).pipe(Effect.provide(loopLayer())),
  );

  it.effect("stops a model that never calls a stop tool at the step limit", () =>
    Effect.gen(function* () {
      const calls: LanguageModelV4CallOptions[] = [];

      yield* useModel({ calls, script: [toolCallStep("Lookup")] });

      const result = yield* runLoop();

      expect(result).toStrictEqual({
        steps: CIRCLE_AGENT_MAX_STEPS,
        toolCalls: CIRCLE_AGENT_MAX_STEPS,
        exhausted: true,
        modelProvider: ModelProvider.OpenAICodex,
      });
      expect(calls).toHaveLength(CIRCLE_AGENT_MAX_STEPS);
    }).pipe(Effect.provide(loopLayer())),
  );

  it.effect("offers only the outcome tools once the turn has used most of its steps", () =>
    Effect.gen(function* () {
      const calls: LanguageModelV4CallOptions[] = [];

      yield* useModel({ calls, script: [toolCallStep("Lookup")] });

      yield* runLoop();

      const offered = Array.map(calls, (call) =>
        Array.map(call.tools ?? [], (definition) => definition.name),
      );

      expect(offered[CIRCLE_AGENT_ANSWER_FROM_STEP - 1]).toContain("Lookup");
      expect(offered[CIRCLE_AGENT_ANSWER_FROM_STEP]).toStrictEqual(STOP_TOOL_NAMES);
      expect(offered.at(-1)).toStrictEqual(STOP_TOOL_NAMES);
    }).pipe(Effect.provide(loopLayer())),
  );

  it.effect("stops a hanging model at the loop timeout and aborts its request", () =>
    Effect.gen(function* () {
      const calls: LanguageModelV4CallOptions[] = [];

      yield* useModel({ calls, script: [toolCallStep("Lookup"), "hang"] });

      const fiber = yield* Effect.fork(runLoop());

      yield* Effect.promise(() => vi.waitFor(() => expect(calls).toHaveLength(2)));
      yield* TestClock.adjust(CIRCLE_AGENT_LOOP_TIMEOUT);

      const result = yield* Fiber.join(fiber);

      expect(result).toStrictEqual({
        steps: 1,
        toolCalls: 1,
        exhausted: true,
        modelProvider: ModelProvider.OpenAICodex,
      });
      expect(calls[1]?.abortSignal?.aborted).toBe(true);
    }).pipe(Effect.provide(loopLayer())),
  );

  it.effect("fails with model_failed when the provider fails", () =>
    Effect.gen(function* () {
      const calls: LanguageModelV4CallOptions[] = [];

      yield* useModel({ calls, script: [new Error("provider exploded")] });

      const error = yield* Effect.flip(runLoop());

      expect(error._tag).toBe("CircleAgentModelFailedError");
      expect(error).toMatchObject({
        reason: "model_failed",
        provider: ModelProvider.OpenAICodex,
        toolCalls: 0,
      });
      expect(calls).toHaveLength(1);
    }).pipe(Effect.provide(loopLayer([null]))),
  );

  it.effect("retries a retryable error once when no tool has been called", () =>
    Effect.gen(function* () {
      const calls: LanguageModelV4CallOptions[] = [];

      yield* useModel({ calls, script: [overloaded(), toolCallStep("Reply")] });

      const fiber = yield* Effect.fork(runLoop());

      yield* advanceUntil(() => calls.length >= 2);

      const result = yield* Fiber.join(fiber);

      expect(result).toStrictEqual({
        steps: 1,
        toolCalls: 1,
        exhausted: false,
        modelProvider: ModelProvider.OpenAICodex,
      });
      expect(calls).toHaveLength(2);
      expect(executed).toStrictEqual(["Reply"]);
    }).pipe(Effect.provide(loopLayer())),
  );

  it.effect("never retries a retryable error once a tool has been called", () =>
    Effect.gen(function* () {
      const calls: LanguageModelV4CallOptions[] = [];

      yield* useModel({
        calls,
        script: [toolCallStep("Lookup"), overloaded(), toolCallStep("Reply")],
      });

      const error = yield* Effect.flip(runLoop());

      expect(error._tag).toBe("CircleAgentModelFailedError");
      expect(error).toMatchObject({
        reason: "model_failed",
        provider: ModelProvider.OpenAICodex,
        toolCalls: 1,
      });
      expect(calls).toHaveLength(2);
      expect(executed).toStrictEqual(["Lookup"]);
    }).pipe(Effect.provide(loopLayer())),
  );

  it.effect("never retries a non-retryable error", () =>
    Effect.gen(function* () {
      const calls: LanguageModelV4CallOptions[] = [];

      yield* useModel({
        calls,
        script: [
          new APICallError({
            message: "Bad request.",
            url: "https://example.invalid/v1/responses",
            requestBodyValues: {},
            statusCode: 400,
          }),
          toolCallStep("Reply"),
        ],
      });

      const fiber = yield* Effect.fork(Effect.flip(runLoop()));

      yield* advanceUntil(() => fiber.unsafePoll() !== null);

      const error = yield* Fiber.join(fiber);

      expect(error._tag).toBe("CircleAgentModelFailedError");
      expect(error).toMatchObject({ toolCalls: 0 });
      expect(calls).toHaveLength(1);
    }).pipe(Effect.provide(loopLayer())),
  );

  it.effect("fails with stale when the provider rejects the member's credentials", () =>
    Effect.gen(function* () {
      const calls: LanguageModelV4CallOptions[] = [];

      yield* useModel({
        calls,
        script: [
          new APICallError({
            message: "Unauthorized",
            url: "https://example.invalid/v1/responses",
            requestBodyValues: {},
            statusCode: 401,
          }),
        ],
      });

      const error = yield* Effect.flip(runLoop());

      expect(error._tag).toBe("CircleAgentModelUnavailableError");
      expect(error).toMatchObject({ reason: "stale" });
    }).pipe(Effect.provide(loopLayer())),
  );

  it.effect("fails with stale when the sign-in lapsed during the turn", () =>
    Effect.gen(function* () {
      const calls: LanguageModelV4CallOptions[] = [];

      yield* useModel({ calls, script: [new Error("credentials refresh failed")] });

      const error = yield* Effect.flip(runLoop());

      expect(error._tag).toBe("CircleAgentModelUnavailableError");
      expect(error).toMatchObject({ reason: "stale" });
    }).pipe(Effect.provide(loopLayer([FAILED_AT]))),
  );

  it.effect("returns a throwing tool's error to the model and keeps going", () =>
    Effect.gen(function* () {
      const calls: LanguageModelV4CallOptions[] = [];

      yield* useModel({ calls, script: [toolCallStep("Explode"), toolCallStep("Reply")] });

      const result = yield* runLoop();

      expect(result).toMatchObject({ steps: 2, toolCalls: 2, exhausted: false });
      expect(promptText(calls[1])).toContain("the lookup tool exploded");
    }).pipe(Effect.provide(loopLayer())),
  );

  it.effect("records the turn generation under the circle agent prompt", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const calls: LanguageModelV4CallOptions[] = [];

      yield* useModel({ calls, script: [toolCallStep("Reply")] });

      yield* runLoop();

      const generations = yield* posthog.getCapturedAiEvents;

      expect(
        generations.filter((event) => event.properties?.$ai_span_name === "circle_agent_turn"),
      ).toContainEqual(
        expect.objectContaining({
          properties: expect.objectContaining({
            $ai_prompt_name: "circle-agent",
            $ai_prompt_version: CIRCLE_AGENT_PROMPT_VERSION,
          }),
        }),
      );
    }).pipe(Effect.provide(loopLayer())),
  );
});

const imageParts = (call: LanguageModelV4CallOptions | undefined) =>
  (call?.prompt ?? []).flatMap((message) =>
    message.role === "user"
      ? message.content.filter((part) => part.type === "file" && part.mediaType === "image/png")
      : [],
  );

describe("runCircleAgentLoop request images", () => {
  it.effect("sends request images when the model accepts them", () =>
    Effect.gen(function* () {
      const calls: LanguageModelV4CallOptions[] = [];

      yield* useModel({ calls, script: [toolCallStep("Reply")] });

      yield* runLoop({
        model: { ...CODEX_MODEL, inputModalities: ["text", "image"] },
        modelProvider: ModelProvider.OpenAICodex,
      });

      expect(imageParts(calls[0])).toHaveLength(1);
    }).pipe(Effect.provide(loopLayer())),
  );

  it.effect("leaves request images out when the model cannot read them", () =>
    Effect.gen(function* () {
      const calls: LanguageModelV4CallOptions[] = [];

      yield* useModel({ calls, script: [toolCallStep("Reply")] });

      yield* runLoop({
        model: { ...CODEX_MODEL, inputModalities: ["text"] },
        modelProvider: ModelProvider.OpenAICodex,
      });

      expect(imageParts(calls[0])).toHaveLength(0);
    }).pipe(Effect.provide(loopLayer())),
  );
});

const DRAFT = "The rollout ships Friday \u2014 after the freeze.";

const REWRITE = "The rollout ships Friday, after the freeze.";

const OUTCOME_OPTIONS = {
  mode: "explicit",
  decisions: false,
  handoff: "none",
  emoji: { cap: 0, usable: [] },
  limitReached: Effect.succeed(false),
  requestAsks: false,
  requestNamesAgents: [],
} as const;

const runOutcomeLoop = Effect.gen(function* () {
  const route = yield* makeRoute(CODEX_ROUTE);
  const outcome = yield* makeOutcomeTools(OUTCOME_OPTIONS);

  executed.length = 0;

  return yield* runCircleAgentOutcomeLoop({
    route,
    instructions: INSTRUCTIONS,
    message: MESSAGE,
    images: [],
    tools: { Lookup: LOOKUP, ...outcome.tools },
    stopToolNames: outcomeToolNames(OUTCOME_OPTIONS),
    choice: outcome.choice,
  });
});

const draftChoice = Option.some(CircleAgentChoice.Reply({ message: DRAFT }));

describe("runCircleAgentOutcomeLoop", () => {
  it.effect("keeps going after a refused reply and posts the rewrite", () =>
    Effect.gen(function* () {
      const calls: LanguageModelV4CallOptions[] = [];

      yield* useModel({
        calls,
        script: [
          toolCallStep("Reply", { message: DRAFT }),
          toolCallStep("Reply", { message: REWRITE }),
        ],
      });

      const { loop, choice } = yield* runOutcomeLoop;

      expect(loop).toMatchObject({ steps: 2, toolCalls: 2, exhausted: false });
      expect(choice).toStrictEqual(Option.some(CircleAgentChoice.Reply({ message: REWRITE })));
      expect(promptText(calls[1])).toContain("call Reply again");
    }).pipe(Effect.provide(loopLayer())),
  );

  it.effect("posts the first draft when the step limit follows a refused reply", () =>
    Effect.gen(function* () {
      const calls: LanguageModelV4CallOptions[] = [];

      yield* useModel({
        calls,
        script: [toolCallStep("Reply", { message: DRAFT }), toolCallStep("Lookup")],
      });

      const { loop, choice } = yield* runOutcomeLoop;

      expect(loop).toMatchObject({ steps: CIRCLE_AGENT_MAX_STEPS, exhausted: true });
      expect(choice).toStrictEqual(draftChoice);
    }).pipe(Effect.provide(loopLayer())),
  );

  it.effect("posts the first draft when the loop times out after a refused reply", () =>
    Effect.gen(function* () {
      const calls: LanguageModelV4CallOptions[] = [];

      yield* useModel({ calls, script: [toolCallStep("Reply", { message: DRAFT }), "hang"] });

      const fiber = yield* Effect.fork(runOutcomeLoop);

      yield* Effect.promise(() => vi.waitFor(() => expect(calls).toHaveLength(2)));
      yield* TestClock.adjust(CIRCLE_AGENT_LOOP_TIMEOUT);

      const { loop, choice } = yield* Fiber.join(fiber);

      expect(loop).toMatchObject({ steps: 1, exhausted: true });
      expect(choice).toStrictEqual(draftChoice);
    }).pipe(Effect.provide(loopLayer())),
  );

  it.effect("posts the first draft when the provider fails after a refused reply", () =>
    Effect.gen(function* () {
      const calls: LanguageModelV4CallOptions[] = [];

      yield* useModel({
        calls,
        script: [toolCallStep("Reply", { message: DRAFT }), new Error("provider exploded")],
      });

      const { loop, choice } = yield* runOutcomeLoop;

      expect(loop).toStrictEqual({
        steps: 1,
        toolCalls: 1,
        exhausted: false,
        modelProvider: ModelProvider.OpenAICodex,
      });
      expect(choice).toStrictEqual(draftChoice);
    }).pipe(Effect.provide(loopLayer([null]))),
  );

  it.effect("still fails when the provider fails before any outcome", () =>
    Effect.gen(function* () {
      const calls: LanguageModelV4CallOptions[] = [];

      yield* useModel({ calls, script: [toolCallStep("Lookup"), new Error("provider exploded")] });

      const error = yield* Effect.flip(runOutcomeLoop);

      expect(error).toMatchObject({ _tag: "CircleAgentModelFailedError", steps: 1, toolCalls: 1 });
    }).pipe(Effect.provide(loopLayer([null]))),
  );

  it.effect("records only the first of parallel outcome calls and stops", () =>
    Effect.gen(function* () {
      const calls: LanguageModelV4CallOptions[] = [];

      yield* useModel({
        calls,
        script: [
          [
            toolCall("StartRun", { acknowledgement: "Starting a run.", brief: "Draft it." }),
            toolCall("Reply", { message: REWRITE }),
            FINISH_WITH_TOOLS,
          ],
          toolCallStep("Lookup"),
        ],
      });

      const { loop, choice } = yield* runOutcomeLoop;

      expect(loop).toMatchObject({ steps: 1, toolCalls: 2, exhausted: false });
      expect(calls).toHaveLength(1);
      expect(Option.isSome(choice)).toBe(true);
    }).pipe(Effect.provide(loopLayer())),
  );
});
