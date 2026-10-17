import type { LanguageModelV4CallOptions, LanguageModelV4StreamPart } from "@ai-sdk/provider";
import type { ModelDetails } from "@reintersect/effect/schema";
import type { ModelMessage, ToolSet } from "ai";
import type {
  DetachedCompactionRequest,
  LiveCompactionRequest,
  SummarizeCompactionSource,
} from "./types";
import { describe, expect, it } from "@effect/vitest";
import { ModelProvider } from "@reintersect/database";
import { claudeCodeProviderOptions } from "@reintersect/effect/ai";
import { PosthogService } from "@reintersect/effect/services/posthog";
import { AiObservabilityTestLayer, UserModelCredentialsTestLayer } from "@reintersect/effect/test";
import { jsonSchema, simulateReadableStream, tool } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { ConfigProvider, Effect, Exit, Layer, Runtime } from "effect";
import { vi } from "vitest";
import { compactionRequestMessage } from "#ai/prompts/index";
import { CompactionSummaryEmptyError, extractSummary, summarizeCompaction } from "./summarize";

const mocks = vi.hoisted(() => {
  const calls: LanguageModelV4CallOptions[] = [];
  const state = { reply: "" };

  const doStream = (options: LanguageModelV4CallOptions) => {
    calls.push(options);

    const chunks: LanguageModelV4StreamPart[] = [
      { type: "stream-start", warnings: [] },
      { type: "text-start", id: "reply" },
      { type: "text-delta", id: "reply", delta: state.reply },
      { type: "text-end", id: "reply" },
      {
        type: "finish",
        usage: {
          inputTokens: { total: 8, noCache: 8, cacheRead: 0, cacheWrite: 0 },
          outputTokens: { total: 4, text: 4, reasoning: 0 },
        },
        finishReason: { unified: "stop", raw: "stop" },
      },
    ];

    return Promise.resolve({
      stream: simulateReadableStream({ chunks, chunkDelayInMs: 0 }),
    });
  };

  return { calls, state, doStream };
});

vi.mock("#ai/fixtureModel", async () => {
  const { MockLanguageModelV4: Mock } = await import("ai/test");

  return {
    createFixtureAdapter: () => (modelId: string) =>
      new Mock({ provider: "reintersect.fixture", modelId, doStream: mocks.doStream }),
  };
});

const LIVE_MODEL_ID = "claude-sonnet-4-6";
const COMPILED_PROMPT = "Compact the conversation.";

const liveModel = new MockLanguageModelV4({
  provider: "anthropic.messages",
  modelId: LIVE_MODEL_ID,
  doStream: mocks.doStream,
});

const FIXTURE_MODEL: ModelDetails = {
  provider: "AnthropicClaudeCode",
  id: "fixture:echo",
  displayName: "Fixture: Echo",
  contextWindow: 200_000,
  reasoningEfforts: ["low", "medium", "high"],
};

const conversation: ModelMessage[] = [
  { role: "user", content: "Sort my inbox" },
  {
    role: "assistant",
    content: [
      { type: "reasoning", text: "thinking hard" },
      { type: "tool-call", toolCallId: "call-1", toolName: "ListMail", input: { folder: "inbox" } },
    ],
  },
  {
    role: "tool",
    content: [
      {
        type: "tool-result",
        toolCallId: "call-1",
        toolName: "ListMail",
        output: { type: "text", value: "Three unread messages" },
      },
    ],
  },
];

const liveTools: ToolSet = {
  ListMail: tool({
    description: "List the mail in a folder",
    inputSchema: jsonSchema<{ folder: string }>({
      type: "object",
      properties: { folder: { type: "string" } },
      required: ["folder"],
    }),
  }),
};

const liveRequest = (modelProvider: ModelProvider): LiveCompactionRequest => ({
  modelProvider,
  model: liveModel,
  modelId: LIVE_MODEL_ID,
  instructions: {
    role: "system",
    content: "You are the Reintersect agent.",
    providerOptions: { anthropic: { cacheControl: { type: "ephemeral" } } },
  },
  tools: liveTools,
  reasoning: "high",
  providerOptions: { openai: { promptCacheKey: "chat-1" } },
});

const detachedRequest: DetachedCompactionRequest = {
  conversationId: "chat-1",
  modelProvider: ModelProvider.AnthropicClaudeCode,
  model: FIXTURE_MODEL,
  userId: "user-1",
  reasoningEffort: "low",
  runtime: Runtime.defaultRuntime as unknown as DetachedCompactionRequest["runtime"],
};

const promptStub = Layer.succeed(PosthogService, {
  prompts: {
    getWithOptions: () =>
      Effect.succeed({
        compiledPrompt: COMPILED_PROMPT,
        prompt: { name: "context-compaction", version: 3 },
      }),
  },
} as never);

const fixtureConfig = ConfigProvider.fromMap(
  new Map([
    ["AGENT_FIXTURE_MODELS", "true"],
    ["APP_STAGE", "local-dev"],
  ]),
).pipe(ConfigProvider.orElse(() => ConfigProvider.fromEnv()));

const summarize = (source: SummarizeCompactionSource, messages: readonly ModelMessage[]) =>
  summarizeCompaction({ source, messages }).pipe(
    Effect.withConfigProvider(fixtureConfig),
    Effect.provide(
      Layer.mergeAll(AiObservabilityTestLayer, UserModelCredentialsTestLayer, promptStub),
    ),
  );

const lastCall = () => mocks.calls.at(-1);

const lastPromptText = () => {
  const last = lastCall()?.prompt.at(-1);

  if (last === undefined || last.role !== "user") return "";

  return last.content.map((part) => (part.type === "text" ? part.text : "")).join("");
};

const cacheBreakpointRoles = () =>
  (lastCall()?.prompt ?? [])
    .filter((message) => message.providerOptions?.anthropic !== undefined)
    .map((message) => message.role);

describe("extractSummary", () => {
  it("takes the inner text of the last summary block", () => {
    const text =
      "<analysis>notes</analysis>\n<summary>\nFirst pass.\n</summary>\n<summary>\nThe final summary.\n</summary>";

    expect(extractSummary(text)).toBe("The final summary.");
  });

  it("drops the analysis block when the model wrote no summary tags", () => {
    expect(extractSummary("<analysis>\nnotes\n</analysis>\n\nThe recap.")).toBe("The recap.");
  });

  it("is empty when nothing survives the analysis block", () => {
    expect(extractSummary("<analysis>\nnotes\n</analysis>\n")).toBe("");
  });
});

describe("summarizeCompaction on the live request", () => {
  it.effect(
    "sends the untouched history, the request last, and the loop's settings at medium",
    () =>
      Effect.gen(function* () {
        mocks.state.reply = "<analysis>notes</analysis>\n<summary>\nThe summary.\n</summary>";

        const summary = yield* summarize(
          { live: liveRequest(ModelProvider.OpenAICodex) },
          conversation,
        );
        const call = lastCall();
        const prompt = call?.prompt ?? [];

        expect(summary).toBe("The summary.");
        expect(prompt.map((message) => message.role)).toStrictEqual([
          "system",
          "user",
          "assistant",
          "tool",
          "user",
        ]);
        expect(JSON.stringify(prompt)).toContain('"type":"tool-call"');
        expect(JSON.stringify(prompt)).not.toContain("tool_call name=");
        expect(JSON.stringify(prompt)).toContain("thinking hard");
        expect(lastPromptText()).toBe(compactionRequestMessage(COMPILED_PROMPT));
        expect(call?.reasoning).toBe("medium");
        expect(call?.maxOutputTokens).toBeUndefined();
        expect(call?.providerOptions).toStrictEqual({ openai: { promptCacheKey: "chat-1" } });
      }),
  );

  it.effect("caps the chat's reasoning effort at medium and keeps a lower one", () =>
    Effect.gen(function* () {
      mocks.state.reply = "<summary>\nThe summary.\n</summary>";

      const efforts = yield* Effect.forEach(
        ["low", "medium", "high", "xhigh", undefined] as const,
        (reasoning) =>
          summarize(
            { live: { ...liveRequest(ModelProvider.OpenAICodex), reasoning } },
            conversation,
          ).pipe(Effect.map(() => lastCall()?.reasoning)),
      );

      expect(efforts).toStrictEqual(["low", "medium", "medium", "medium", "medium"]);
    }),
  );

  it.effect("keeps the tool definitions and refuses tool calls on Codex", () =>
    Effect.gen(function* () {
      mocks.state.reply = "<summary>\nThe summary.\n</summary>";

      yield* summarize({ live: liveRequest(ModelProvider.OpenAICodex) }, conversation);
      const call = lastCall();

      expect(call?.tools).toHaveLength(1);
      expect(call?.tools?.at(0)).toMatchObject({
        type: "function",
        name: "ListMail",
        description: "List the mail in a folder",
      });
      expect(call?.toolChoice).toStrictEqual({ type: "none" });
    }),
  );

  it.effect("leaves the tool choice alone for Claude Code", () =>
    Effect.gen(function* () {
      mocks.state.reply = "<summary>\nThe summary.\n</summary>";

      yield* summarize({ live: liveRequest(ModelProvider.AnthropicClaudeCode) }, conversation);

      expect(lastCall()?.toolChoice).toStrictEqual({ type: "auto" });
    }),
  );

  it.effect("drops the live Claude request's native max effort to medium during compaction", () =>
    Effect.gen(function* () {
      mocks.state.reply = "<summary>\nThe summary.\n</summary>";

      yield* summarize(
        {
          live: {
            ...liveRequest(ModelProvider.AnthropicClaudeCode),
            reasoning: undefined,
            providerOptions: {
              openai: { promptCacheKey: "chat-1" },
              ...claudeCodeProviderOptions("max"),
            },
          },
        },
        conversation,
      );
      const call = lastCall();

      expect(call?.reasoning).toBe("medium");
      expect(call?.providerOptions).toStrictEqual({
        openai: { promptCacheKey: "chat-1" },
        anthropic: {},
      });
      expect(call?.toolChoice).toStrictEqual({ type: "auto" });
    }),
  );

  it.effect("carries one trailing Anthropic breakpoint on the appended request", () =>
    Effect.gen(function* () {
      mocks.state.reply = "<summary>\nThe summary.\n</summary>";

      yield* summarize({ live: liveRequest(ModelProvider.AnthropicClaudeCode) }, conversation);

      expect(cacheBreakpointRoles()).toStrictEqual(["system", "user"]);
      expect(lastCall()?.prompt.at(-1)?.providerOptions).toStrictEqual({
        anthropic: { cacheControl: { type: "ephemeral" } },
      });
    }),
  );

  it.effect("fails when the model returns nothing usable", () =>
    Effect.gen(function* () {
      mocks.state.reply = "<analysis>only notes</analysis>";

      const exit = yield* summarize(
        { live: liveRequest(ModelProvider.AnthropicClaudeCode) },
        conversation,
      ).pipe(Effect.exit);

      expect(exit).toStrictEqual(
        Exit.fail(new CompactionSummaryEmptyError({ modelId: LIVE_MODEL_ID })),
      );
    }),
  );
});

describe("summarizeCompaction on the detached request", () => {
  it.effect("textualises the history and sends no tools and no instructions", () =>
    Effect.gen(function* () {
      mocks.state.reply = "<analysis>notes</analysis>\n<summary>\nThe recap.\n</summary>";

      const summary = yield* summarize({ detached: detachedRequest }, conversation);
      const call = lastCall();
      const prompt = JSON.stringify(call?.prompt);

      expect(summary).toBe("The recap.");
      expect(call?.prompt.map((message) => message.role)).toStrictEqual([
        "user",
        "assistant",
        "user",
        "user",
      ]);
      expect(call?.tools).toBeUndefined();
      expect(prompt).toContain("tool_call name=");
      expect(prompt).toContain("tool_result name=");
      expect(prompt).not.toContain("thinking hard");
      expect(lastPromptText()).toBe(compactionRequestMessage(COMPILED_PROMPT));
      expect(call?.reasoning).toBe("low");
      expect(call?.maxOutputTokens).toBeUndefined();
      expect(call?.providerOptions).toStrictEqual({});
    }),
  );

  it.effect("runs detached Claude compaction of a max-effort chat at medium", () =>
    Effect.gen(function* () {
      mocks.state.reply = "<summary>\nThe recap.\n</summary>";

      yield* summarize({ detached: { ...detachedRequest, reasoningEffort: "max" } }, conversation);
      const call = lastCall();

      expect(call?.reasoning).toBe("medium");
      expect(call?.providerOptions).toStrictEqual({});
    }),
  );

  it.effect("keeps Anthropic effort settings out of detached Codex compaction", () =>
    Effect.gen(function* () {
      mocks.state.reply = "<summary>\nThe recap.\n</summary>";

      yield* summarize(
        {
          detached: {
            ...detachedRequest,
            modelProvider: ModelProvider.OpenAICodex,
            reasoningEffort: "max",
          },
        },
        conversation,
      );

      expect(lastCall()?.providerOptions).toBeUndefined();
    }),
  );

  it.effect("fails when the detached model returns nothing usable", () =>
    Effect.gen(function* () {
      mocks.state.reply = "<analysis>only notes</analysis>";

      const exit = yield* summarize({ detached: detachedRequest }, conversation).pipe(Effect.exit);

      expect(exit).toStrictEqual(
        Exit.fail(new CompactionSummaryEmptyError({ modelId: FIXTURE_MODEL.id })),
      );
    }),
  );
});
