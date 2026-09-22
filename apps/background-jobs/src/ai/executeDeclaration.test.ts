import type { LanguageModelV4CallOptions, LanguageModelV4StreamPart } from "@ai-sdk/provider";
import type { InferUIMessageChunk, ModelMessage, UIMessageStreamWriter } from "ai";
import type { AgentStreamEnd } from "#ai/agentStream";
import type { AgentUIMessage } from "#exports/ai/index";
import { describe, expect, it } from "@effect/vitest";
import { ModelProvider, PrismaService } from "@reintersect/database";
import { claudeCodeProviderOptions, effectToolkitToAiSdkToolset } from "@reintersect/effect/ai";
import {
  AiObservabilityTestLayer,
  PosthogTest,
  provideTestAiTrace,
} from "@reintersect/effect/test";
import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { Effect, Fiber, Layer, Option, Ref, Runtime, Stream, TestClock } from "effect";
import { identity } from "effect/Function";
import { ExecuteToolkit, ExecuteToolkitLive } from "#ai/tools/reintersectToolkit";
import {
  EXECUTE_DECLARATION_TIMEOUT,
  needsDeclaration,
  observeExecuteSignals,
  runDeclarationSegment,
  TASK_OUTCOME_TOOL_NAMES,
} from "./executeDeclaration";
import { makeMessageTiming } from "./streamTiming";

type Chunk = InferUIMessageChunk<AgentUIMessage>;

const REPLY_MESSAGE_ID = "assistant-reply-1";

const PROMPT_REF = { name: "reintersect-agent", version: 4 } as const;

const layer = Layer.merge(AiObservabilityTestLayer, Layer.succeed(PrismaService, {} as never));

const collectingWriter = (writes: Chunk[]) =>
  ({
    write: (chunk: Chunk) => {
      writes.push(chunk);
    },
    merge: () => {},
    onError: undefined,
  }) as unknown as UIMessageStreamWriter<AgentUIMessage>;

const STREAM_START: LanguageModelV4StreamPart = { type: "stream-start", warnings: [] };

const declarationParts = (toolName: string): LanguageModelV4StreamPart[] => [
  {
    type: "tool-call",
    toolCallId: "call-1",
    toolName,
    input: JSON.stringify({ summary: "Filed three Linear issues.", reason: "Blocked." }),
  },
  {
    type: "finish",
    usage: {
      inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
      outputTokens: { total: 4, text: 4, reasoning: 0 },
    },
    finishReason: { unified: "tool-calls", raw: "tool-calls" },
  },
];

interface ScriptedModelOptions {
  readonly parts?: LanguageModelV4StreamPart[];
  readonly hang?: boolean;
  readonly fail?: boolean;
  readonly calls: LanguageModelV4CallOptions[];
}

const scriptedModel = ({ parts, hang, fail, calls }: ScriptedModelOptions) =>
  new MockLanguageModelV4({
    provider: "anthropic.messages",
    modelId: "claude-sonnet-4-5",
    doStream: (options: LanguageModelV4CallOptions) => {
      calls.push(options);

      if (fail === true) return Promise.reject(new Error("provider exploded"));
      if (hang === true) return new Promise(() => {});

      return Promise.resolve({
        stream: simulateReadableStream({ chunks: [STREAM_START, ...(parts ?? [])] }),
      });
    },
  });

const runSegment = (
  model: MockLanguageModelV4,
  writes: Chunk[],
  messages: ModelMessage[] = [{ role: "user", content: "Sort my inbox" }],
) =>
  Effect.gen(function* () {
    const runtime = yield* Effect.runtime<PrismaService>();
    const meta = yield* makeMessageTiming([], 0);
    const tools = yield* effectToolkitToAiSdkToolset({
      toolkit: ExecuteToolkit,
      runtime: Runtime.defaultRuntime,
      transformToolEffect: identity,
    }).pipe(Effect.provide(ExecuteToolkitLive));

    return yield* runDeclarationSegment({
      writer: collectingWriter(writes),
      model,
      instructions: { role: "system", content: "You are helpful." },
      messages,
      tools,
      replyMessageId: REPLY_MESSAGE_ID,
      meta,
      modelProvider: ModelProvider.AnthropicClaudeCode,
      promptRef: PROMPT_REF,
      runtime,
    });
  }).pipe(provideTestAiTrace());

const toolInputChunks = (writes: Chunk[]) =>
  writes.filter((chunk) => chunk.type === "tool-input-available");

const startChunk = (writes: Chunk[]) => writes.find((written) => written.type === "start");

const promptText = (call: LanguageModelV4CallOptions | undefined) =>
  JSON.stringify(call?.prompt ?? []);

describe("runDeclarationSegment", () => {
  it.effect("asks for exactly one outcome tool call and writes it on the same reply", () =>
    Effect.gen(function* () {
      const calls: LanguageModelV4CallOptions[] = [];
      const writes: Chunk[] = [];

      const result = yield* runSegment(
        scriptedModel({ calls, parts: declarationParts("TaskComplete") }),
        writes,
      );

      expect(result).toBe("declared");
      expect(calls).toHaveLength(1);
      expect(calls[0]?.tools?.map((tool) => tool.name).sort()).toStrictEqual([
        ...TASK_OUTCOME_TOOL_NAMES,
      ]);
      expect(calls[0]?.toolChoice).toStrictEqual({ type: "required" });
      expect(promptText(calls[0])).toContain("Call exactly one of TaskComplete or TaskFailed now.");

      expect(startChunk(writes)).toMatchObject({ messageId: REPLY_MESSAGE_ID });
      expect(toolInputChunks(writes)).toMatchObject([{ toolName: "TaskComplete" }]);
    }).pipe(Effect.provide(layer)),
  );

  it.effect("starts the segment on the reply id even after a prior assistant message", () =>
    Effect.gen(function* () {
      const calls: LanguageModelV4CallOptions[] = [];
      const writes: Chunk[] = [];

      yield* runSegment(scriptedModel({ calls, parts: declarationParts("TaskComplete") }), writes, [
        { role: "user", content: "Sort my inbox" },
        { role: "assistant", content: [{ type: "text", text: "Sorted the first batch." }] },
      ]);

      expect(startChunk(writes)).toMatchObject({ messageId: REPLY_MESSAGE_ID });
    }).pipe(Effect.provide(layer)),
  );

  it.effect("forwards native max effort to the outcome declaration", () =>
    Effect.gen(function* () {
      const runtime = yield* Effect.runtime<PrismaService>();
      const meta = yield* makeMessageTiming([], 0);
      const tools = yield* effectToolkitToAiSdkToolset({
        toolkit: ExecuteToolkit,
        runtime: Runtime.defaultRuntime,
        transformToolEffect: identity,
      }).pipe(Effect.provide(ExecuteToolkitLive));

      const calls: LanguageModelV4CallOptions[] = [];
      const result = yield* runDeclarationSegment({
        writer: collectingWriter([]),
        model: scriptedModel({ calls, parts: declarationParts("TaskComplete") }),
        instructions: undefined,
        messages: [{ role: "user", content: "Sort my inbox" }],
        tools,
        replyMessageId: REPLY_MESSAGE_ID,
        meta,
        modelProvider: ModelProvider.AnthropicClaudeCode,
        promptRef: PROMPT_REF,
        providerOptions: claudeCodeProviderOptions("max"),
        runtime,
      });

      expect(result).toBe("declared");
      expect(calls[0]?.reasoning).toBeUndefined();
      expect(calls[0]?.providerOptions).toStrictEqual({
        anthropic: { effort: "max", thinking: { type: "adaptive" } },
      });
      expect(calls[0]?.toolChoice).toStrictEqual({ type: "required" });
    }).pipe(provideTestAiTrace(), Effect.provide(layer)),
  );

  it.effect("reports undeclared and writes no error card when the model hangs", () =>
    Effect.gen(function* () {
      const calls: LanguageModelV4CallOptions[] = [];
      const writes: Chunk[] = [];

      const fiber = yield* Effect.fork(runSegment(scriptedModel({ calls, hang: true }), writes));

      yield* TestClock.adjust(EXECUTE_DECLARATION_TIMEOUT);
      const result = yield* Fiber.join(fiber);

      expect(result).toBe("undeclared");
      expect(writes.filter((chunk) => chunk.type === "data-agentError")).toHaveLength(0);
    }).pipe(Effect.provide(layer)),
  );

  it.effect("reports undeclared and writes no error card when the provider fails", () =>
    Effect.gen(function* () {
      const calls: LanguageModelV4CallOptions[] = [];
      const writes: Chunk[] = [];

      const result = yield* runSegment(scriptedModel({ calls, fail: true }), writes);

      expect(result).toBe("undeclared");
      expect(writes.filter((chunk) => chunk.type === "data-agentError")).toHaveLength(0);
    }).pipe(Effect.provide(layer)),
  );

  it.effect("records one declaration generation on the turn trace", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const calls: LanguageModelV4CallOptions[] = [];

      yield* runSegment(scriptedModel({ calls, parts: declarationParts("TaskFailed") }), []);

      const generations = yield* posthog.getCapturedAiEvents;

      expect(
        generations.filter((event) => event.properties?.$ai_span_name === "agent_declaration"),
      ).toHaveLength(1);
    }).pipe(Effect.provide(layer)),
  );
});

const chunk = (toolName: string): Chunk =>
  ({
    type: "tool-input-available",
    toolCallId: "call-1",
    toolName,
    input: {},
  }) as unknown as Chunk;

const observedSignals = (chunks: readonly Chunk[]) =>
  Effect.gen(function* () {
    const declared = yield* Ref.make(false);
    const awaitingClient = yield* Ref.make(false);

    yield* Stream.runDrain(
      observeExecuteSignals({ declared, awaitingClient })(Stream.fromIterable(chunks)),
    );

    return { declared: yield* Ref.get(declared), awaitingClient: yield* Ref.get(awaitingClient) };
  });

describe("observeExecuteSignals", () => {
  it.effect("flags an outcome declaration", () =>
    Effect.gen(function* () {
      expect(yield* observedSignals([chunk("TaskFailed")])).toStrictEqual({
        declared: true,
        awaitingClient: false,
      });
    }),
  );

  it.effect("flags a pending client tool", () =>
    Effect.gen(function* () {
      expect(yield* observedSignals([chunk("multiChoice")])).toStrictEqual({
        declared: false,
        awaitingClient: true,
      });
    }),
  );

  it.effect("ignores every other tool call", () =>
    Effect.gen(function* () {
      expect(yield* observedSignals([chunk("SearchReintersect")])).toStrictEqual({
        declared: false,
        awaitingClient: false,
      });
    }),
  );
});

const COMPLETED: AgentStreamEnd = { _tag: "completed" };

describe("needsDeclaration", () => {
  it("asks for a declaration on a completed execute turn that declared nothing", () => {
    expect(
      needsDeclaration({
        purpose: "execute",
        end: COMPLETED,
        declared: false,
        awaitingClient: false,
      }),
    ).toBe(true);
  });

  it.each([
    ["the turn already declared", { declared: true, awaitingClient: false, end: COMPLETED }],
    ["a client tool is pending", { declared: false, awaitingClient: true, end: COMPLETED }],
    [
      "the stream failed",
      {
        declared: false,
        awaitingClient: false,
        end: {
          _tag: "failed",
          attempt: 1,
          providerCause: Option.none(),
        } satisfies AgentStreamEnd,
      },
    ],
    [
      "the provider declined",
      {
        declared: false,
        awaitingClient: false,
        end: { _tag: "declined" } satisfies AgentStreamEnd,
      },
    ],
  ])("stays quiet when %s", (_label, options) => {
    expect(needsDeclaration({ purpose: "execute", ...options })).toBe(false);
  });

  it("never asks on a chat turn", () => {
    expect(
      needsDeclaration({ purpose: "chat", end: COMPLETED, declared: false, awaitingClient: false }),
    ).toBe(false);
  });
});
