import type {
  LanguageModelV4CallOptions,
  LanguageModelV4Prompt,
  LanguageModelV4StreamPart,
} from "@ai-sdk/provider";
import { heading, prose } from "@reintersect/database/agentFixtures";
import { stripSystemMetadata } from "@reintersect/effect/utils";
import { APICallError, simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";

const FIXTURE_USAGE = {
  inputTokens: { total: 128, noCache: 128, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 256, text: 220, reasoning: 36 },
};

const STREAM_START: LanguageModelV4StreamPart = { type: "stream-start", warnings: [] };
const FINISH: LanguageModelV4StreamPart = {
  type: "finish",
  usage: FIXTURE_USAGE,
  finishReason: { unified: "stop", raw: "stop" },
};

const QUESTION_TOOL_CALL: LanguageModelV4StreamPart = {
  type: "tool-call",
  toolCallId: "fixturequestioncall",
  toolName: "multiChoice",
  input: JSON.stringify({
    questions: [
      {
        title: "Which environment should I target?",
        subtitle: "Pick where this change lands first.",
        replies: [
          { reply: "Staging", replySubtitle: "Deploy to staging and verify before promoting." },
          { reply: "Production", replySubtitle: "Ship straight to production." },
        ],
      },
    ],
  }),
};

const QUESTION_FINISH: LanguageModelV4StreamPart = {
  type: "finish",
  usage: FIXTURE_USAGE,
  finishReason: { unified: "tool-calls", raw: "tool_use" },
};

const textParts = (id: string, text: string): LanguageModelV4StreamPart[] => [
  { type: "text-start", id },
  ...text.split(/(?<= )/).map((delta) => ({ type: "text-delta" as const, id, delta })),
  { type: "text-end", id },
];

const reasoningParts = (id: string, text: string): LanguageModelV4StreamPart[] => [
  { type: "reasoning-start", id },
  ...text.split(/(?<= )/).map((delta) => ({ type: "reasoning-delta" as const, id, delta })),
  { type: "reasoning-end", id },
];

const promptText = (prompt: LanguageModelV4Prompt) => {
  const userMessages = prompt.filter((message) => message.role === "user");
  const lastUser = userMessages[userMessages.length - 1];

  if (lastUser === undefined) return "";

  return stripSystemMetadata(
    lastUser.content.flatMap((part) => (part.type === "text" ? [part.text] : [])).join("\n"),
  );
};

const overloadedError = () =>
  new APICallError({
    message: "Fixture model reported an overload",
    url: "https://fixture.invalid/v1/messages",
    requestBodyValues: {},
    statusCode: 529,
    responseBody: '{"type":"error","error":{"type":"overloaded_error"}}',
    isRetryable: false,
  });

const failingStream = () =>
  new ReadableStream<LanguageModelV4StreamPart>({
    start(controller) {
      controller.error(overloadedError());
    },
  });

const flakyState = { failNext: true };

interface FixtureStreamOptions {
  modelId: string;
  options: LanguageModelV4CallOptions;
}

const fixtureChunks = ({ modelId, options }: FixtureStreamOptions) => {
  if (modelId === "fixture:error") return null;

  if (modelId === "fixture:flaky") {
    const { failNext } = flakyState;

    flakyState.failNext = !failNext;

    if (failNext) return null;
  }

  if (modelId === "fixture:kitchen-sink") {
    return {
      chunkDelayInMs: 20,
      chunks: [
        STREAM_START,
        ...reasoningParts(
          "fixturereasoning",
          "**Composing the kitchen sink**\nStreaming a long markdown answer through the whole pipeline.",
        ),
        ...textParts("fixturetext", `${heading(1)}\n\n${prose({ paragraphs: 8, seed: 5 })}`),
        FINISH,
      ],
    };
  }

  if (modelId === "fixture:slow") {
    return {
      chunkDelayInMs: 150,
      chunks: [
        STREAM_START,
        ...reasoningParts(
          "fixturereasoning",
          "**Taking it slow**\nThis stream is deliberately long so you can stop or resume it.",
        ),
        ...textParts("fixturetext", prose({ paragraphs: 10, seed: 7 })),
        FINISH,
      ],
    };
  }

  if (modelId === "fixture:question") {
    return {
      chunkDelayInMs: 20,
      chunks: [
        STREAM_START,
        ...reasoningParts(
          "fixturereasoning",
          "**Pausing for input**\nThis fixture asks one question and waits for the user's answer.",
        ),
        ...textParts("fixturetext", "Before I continue, one quick question."),
        QUESTION_TOOL_CALL,
        QUESTION_FINISH,
      ],
    };
  }

  const recovered = modelId === "fixture:flaky" ? "Recovered after the overload.\n\n" : "";
  const quoted = promptText(options.prompt).split("\n").join("\n> ");

  return {
    chunkDelayInMs: 30,
    chunks: [
      STREAM_START,
      ...reasoningParts(
        "fixturereasoning",
        "**Echoing the prompt**\nNo model is connected — this reply streams from the fixture adapter.",
      ),
      ...textParts("fixturetext", `${recovered}You said:\n\n> ${quoted}`),
      FINISH,
    ],
  };
};

export const createFixtureAdapter = () => (modelId: string) =>
  new MockLanguageModelV4({
    provider: "reintersect.fixture",
    modelId,
    doStream: (options) => {
      const scripted = fixtureChunks({ modelId, options });

      if (scripted === null) return Promise.resolve({ stream: failingStream() });

      return Promise.resolve({
        stream: simulateReadableStream({
          chunks: scripted.chunks,
          chunkDelayInMs: scripted.chunkDelayInMs,
        }),
      });
    },
  });
