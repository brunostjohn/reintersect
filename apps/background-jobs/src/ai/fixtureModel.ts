import type {
  LanguageModelV4CallOptions,
  LanguageModelV4Prompt,
  LanguageModelV4StreamPart,
} from "@ai-sdk/provider";
import { heading, prose } from "@reintersect/database/agentFixtures";
import { parseExternalReferenceUrl } from "@reintersect/effect/schema";
import { SYSTEM_MESSAGE_TAG, stripSystemMetadata } from "@reintersect/effect/utils";
import { APICallError, simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { Array, Option, pipe } from "effect";
import {
  CIRCLE_REPLY_FIXTURE_MODEL_ID,
  circleReplyDelayMs,
  circleReplyStep,
} from "#ai/fixtureCircleReply";
import { LONG_CODING_TURN_ANSWER, LONG_CODING_TURN_STEPS } from "#ai/fixtureLongCodingTurn";
import { COMPACTION_REQUEST_KIND } from "#ai/prompts/index";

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

const PROGRESS_TOOL_CALL: LanguageModelV4StreamPart = {
  type: "tool-call",
  toolCallId: "fixtureprogresscall",
  toolName: "ReportProgress",
  input: JSON.stringify({
    update:
      "Read the conversation and the decision behind it, and started drafting the follow-ups.",
  }),
};

const COMPLETE_TOOL_CALL: LanguageModelV4StreamPart = {
  type: "tool-call",
  toolCallId: "fixturecompletecall",
  toolName: "TaskComplete",
  input: JSON.stringify({
    summary: "Filed the three follow-ups and linked them back to this conversation.",
  }),
};

const TOOL_FINISH: LanguageModelV4StreamPart = {
  type: "finish",
  usage: FIXTURE_USAGE,
  finishReason: { unified: "tool-calls", raw: "tool_use" },
};

const offersTool = (options: LanguageModelV4CallOptions, toolName: string) =>
  options.tools?.some((tool) => tool.type === "function" && tool.name === toolName) ?? false;

const hasToolResult = (prompt: LanguageModelV4Prompt, toolName: string) =>
  prompt.some(
    (message) =>
      message.role === "tool" &&
      message.content.some((part) => part.type === "tool-result" && part.toolName === toolName),
  );

const toolResultsThisTurn = (prompt: LanguageModelV4Prompt) =>
  pipe(
    Array.findLastIndex(prompt, (message) => message.role === "user"),
    Option.match({
      onNone: () => prompt,
      onSome: (index) => Array.drop(prompt, index + 1),
    }),
    Array.flatMap((message) => (message.role === "tool" ? message.content : [])),
    Array.filter((part) => part.type === "tool-result"),
  ).length;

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

const CODEX_SUMMARIES = [
  "**Scoping the change**\n\nThe retry ladder lives in the worker and only the backoff constants differ between the two callers. Nothing else in the pipeline reads them.",
  "**Checking the token ramp**\n\nEach attempt doubles the delay and jitters it. That keeps a provider outage from synchronising every open conversation at once.",
  "**Confirming the override order**\n\nThe caller's explicit schedule wins over the default. A missing schedule falls back to the bounded ladder.",
  "**Wrapping up**\n\nThe parked reader is the only case worth compensating and the anchor already handles it.",
];

const waitingParts = (id: string, ticks: number): LanguageModelV4StreamPart[] =>
  Array.makeBy(ticks, () => ({ type: "reasoning-delta" as const, id, delta: "" }));

const claudeThinkingParts = () =>
  Array.makeBy(5, (block) =>
    reasoningParts(`fixturethinking${block}`, prose({ paragraphs: 10, seed: 11 + block })),
  ).flat();

const codexSummaryParts = () => [
  { type: "reasoning-start" as const, id: "fixturesummary0" },
  ...waitingParts("fixturesummary0", 40),
  ...CODEX_SUMMARIES[0].split(/(?<= )/).map((delta) => ({
    type: "reasoning-delta" as const,
    id: "fixturesummary0",
    delta,
  })),
  { type: "reasoning-end" as const, id: "fixturesummary0" },
  ...Array.drop(CODEX_SUMMARIES, 1).flatMap((summary, index) =>
    reasoningParts(`fixturesummary${index + 1}`, summary),
  ),
];

const longCodingTurnChunks = (completedSteps: number): LanguageModelV4StreamPart[] =>
  Option.match(Array.get(LONG_CODING_TURN_STEPS, completedSteps), {
    onNone: () => [STREAM_START, ...textParts("fixtureanswer", LONG_CODING_TURN_ANSWER), FINISH],
    onSome: ({ step, reasoning, wrapUp, toolName, input }) => [
      STREAM_START,
      ...reasoningParts(`fixturereasoning${step}`, reasoning),
      ...Option.match(wrapUp, {
        onNone: () => [],
        onSome: (text) => textParts(`fixturetext${step}`, text),
      }),
      {
        type: "tool-call" as const,
        toolCallId: `fixturelongturn${step}`,
        toolName,
        input: JSON.stringify(input),
      },
      TOOL_FINISH,
    ],
  });

const COMPACTION_REQUEST_OPEN_TAG = `<${SYSTEM_MESSAGE_TAG} kind="${COMPACTION_REQUEST_KIND}"`;

const isCompactionRequest = (text: string) => text.startsWith(COMPACTION_REQUEST_OPEN_TAG);

const AGENT_CHAT_REFERENCE =
  /<ExternalReference provider="(linear|github)" identifier="([^"<>]+)" url="([^"]+)"(?: title="[^"]*")? \/>/g;

const RENDERED_REFERENCE =
  /<Reference(?: kind="[^"]*")? provider="(linear|github)" identifier="([^"<>]+)"(?: title="[^"]*")?(?: status="[^"]*")? url="([^"]+)"(?: stale="true")? \/>/g;

const referenceLink = (token: string, provider: string, identifier: string, encodedUrl: string) => {
  const url = encodedUrl.replaceAll("&amp;", "&");
  const target = parseExternalReferenceUrl(url);

  return target?.provider === provider && target.identifier === identifier && target.url === url
    ? `[${identifier}](<${url}>)`
    : token;
};

const externalReferenceLinks = (text: string) =>
  text
    .replaceAll(AGENT_CHAT_REFERENCE, referenceLink)
    .replaceAll(RENDERED_REFERENCE, referenceLink);

const promptText = (prompt: LanguageModelV4Prompt) =>
  pipe(
    prompt,
    Array.filter((message) => message.role === "user"),
    Array.map((message) =>
      stripSystemMetadata(
        message.content.flatMap((part) => (part.type === "text" ? [part.text] : [])).join("\n"),
      ),
    ),
    Array.findLast((text) => !isCompactionRequest(text)),
    Option.getOrElse(() => ""),
  );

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

interface FixtureScript {
  chunkDelayInMs: number;
  chunks: LanguageModelV4StreamPart[];
}

const SCRIPTED_FIXTURES: Record<string, () => FixtureScript> = {
  "fixture:kitchen-sink": () => ({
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
  }),
  "fixture:slow": () => ({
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
  }),
  "fixture:claude-thinking": () => ({
    chunkDelayInMs: 15,
    chunks: [
      STREAM_START,
      ...claudeThinkingParts(),
      ...textParts("fixturetext", prose({ paragraphs: 6, seed: 3 })),
      FINISH,
    ],
  }),
  "fixture:codex-summary": () => ({
    chunkDelayInMs: 25,
    chunks: [
      STREAM_START,
      ...codexSummaryParts(),
      ...textParts("fixturetext", prose({ paragraphs: 3, seed: 9 })),
      FINISH,
    ],
  }),
  "fixture:question": () => ({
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
  }),
};

const circleReplyChunks = (options: LanguageModelV4CallOptions) => {
  const message = promptText(options.prompt);
  const toolResults = toolResultsThisTurn(options.prompt);
  const step = circleReplyStep({
    message,
    toolResults,
    offers: (toolName) => offersTool(options, toolName),
  });

  return {
    initialDelayInMs: toolResults === 0 ? circleReplyDelayMs(message) : 0,
    chunkDelayInMs: 20,
    chunks:
      step._tag === "ToolCall"
        ? [
            STREAM_START,
            {
              type: "tool-call" as const,
              toolCallId: step.toolCallId,
              toolName: step.toolName,
              input: step.input,
            },
            TOOL_FINISH,
          ]
        : [STREAM_START, ...textParts("fixturetext", step.text), FINISH],
  };
};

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

  const scripted = SCRIPTED_FIXTURES[modelId];

  if (scripted) return scripted();

  if (modelId === CIRCLE_REPLY_FIXTURE_MODEL_ID) return circleReplyChunks(options);

  if (modelId === "fixture:long-coding-turn") {
    return {
      initialDelayInMs: 1000,
      chunkDelayInMs: 12,
      chunks: longCodingTurnChunks(toolResultsThisTurn(options.prompt)),
    };
  }

  if (modelId === "fixture:execute-run") {
    if (!hasToolResult(options.prompt, "ReportProgress")) {
      return {
        chunkDelayInMs: 20,
        chunks: [
          STREAM_START,
          ...reasoningParts(
            "fixturereasoning",
            "**Working the brief**\nThis fixture reports progress, replies, then completes the task.",
          ),
          PROGRESS_TOOL_CALL,
          TOOL_FINISH,
        ],
      };
    }

    const reply = textParts(
      "fixturetext",
      "I filed the three follow-ups and linked each one back to this conversation.",
    );

    if (!offersTool(options, "TaskComplete")) {
      return { chunkDelayInMs: 20, chunks: [STREAM_START, ...reply, FINISH] };
    }

    if (!hasToolResult(options.prompt, "TaskComplete")) {
      return {
        chunkDelayInMs: 20,
        chunks: [STREAM_START, ...reply, COMPLETE_TOOL_CALL, TOOL_FINISH],
      };
    }

    return { chunkDelayInMs: 20, chunks: [STREAM_START, FINISH] };
  }

  const recovered = modelId === "fixture:flaky" ? "Recovered after the overload.\n\n" : "";
  const quoted = externalReferenceLinks(promptText(options.prompt)).split("\n").join("\n> ");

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

      return Promise.resolve({ stream: simulateReadableStream(scripted) });
    },
  });
