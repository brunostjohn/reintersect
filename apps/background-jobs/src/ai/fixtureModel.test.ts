import type {
  LanguageModelV4CallOptions,
  LanguageModelV4Prompt,
  LanguageModelV4StreamPart,
} from "@ai-sdk/provider";
import { UserModelCredentials } from "@reintersect/effect/services";
import {
  SYSTEM_MESSAGE_TAG,
  SYSTEM_METADATA_CLOSE_TAG,
  SYSTEM_METADATA_OPEN_TAG,
} from "@reintersect/effect/utils";
import { renderAgentDocument } from "@reintersect/tiptap/server";
import { APICallError } from "ai";
import { Schema } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFixtureAdapter } from "#ai/fixtureModel";
import { COMPACTION_REQUEST_KIND } from "#ai/prompts/index";
import { ListEmojis } from "#ai/tools/listEmojis";
import { ReportProgress } from "#ai/tools/reportProgress";
import { SetTodos } from "#ai/tools/setTodos";

const CALL_OPTIONS = {
  prompt: [
    {
      role: "user",
      content: [{ type: "text", text: "Summarise the billing changes." }],
    },
  ],
} as LanguageModelV4CallOptions;

const drain = async (stream: ReadableStream<LanguageModelV4StreamPart>) => {
  const parts: LanguageModelV4StreamPart[] = [];
  const reader = stream.getReader();

  while (true) {
    const { done, value } = await reader.read();

    if (done) return parts;

    parts.push(value);
  }
};

const LONG_TURN_PROMPT: LanguageModelV4Prompt = [
  {
    role: "user",
    content: [{ type: "text", text: "Find out why the agent view slows down on long turns." }],
  },
];

const WRAP_UP_STEPS = [8, 16, 24, 32];

const TOOL_STEP_SHAPE = ["stream-start", "reasoning-start", "reasoning-end", "tool-call", "finish"];

const WRAP_UP_STEP_SHAPE = [
  "stream-start",
  "reasoning-start",
  "reasoning-end",
  "text-start",
  "text-end",
  "tool-call",
  "finish",
];

const TOOL_INPUT_DECODERS: Record<string, (input: unknown) => unknown> = {
  [ListEmojis.name]: Schema.decodeUnknownSync(ListEmojis.parametersSchema),
  [ReportProgress.name]: Schema.decodeUnknownSync(ReportProgress.parametersSchema),
  [SetTodos.name]: Schema.decodeUnknownSync(SetTodos.parametersSchema),
};

const partShape = (parts: LanguageModelV4StreamPart[]) =>
  parts.map(({ type }) => type).filter((type) => !type.endsWith("-delta"));

const reasoningText = (parts: LanguageModelV4StreamPart[]) =>
  parts.flatMap((part) => (part.type === "reasoning-delta" ? [part.delta] : [])).join("");

const visibleText = (parts: LanguageModelV4StreamPart[]) =>
  parts.flatMap((part) => (part.type === "text-delta" ? [part.delta] : [])).join("");

const toolCalls = (parts: LanguageModelV4StreamPart[]) =>
  parts.flatMap((part) => (part.type === "tool-call" ? [part] : []));

const streamLongTurnStep = async (prompt: LanguageModelV4Prompt) => {
  const { stream } = await createFixtureAdapter()("fixture:long-coding-turn").doStream({ prompt });
  const parts = drain(stream);

  await vi.runAllTimersAsync();

  return parts;
};

const runLongTurn = async (
  prompt: LanguageModelV4Prompt,
  steps: LanguageModelV4StreamPart[][] = [],
): Promise<LanguageModelV4StreamPart[][]> => {
  const parts = await streamLongTurnStep(prompt);
  const calls = toolCalls(parts);
  const ran = [...steps, parts];

  if (calls.length === 0 || ran.length > 60) return ran;

  return runLongTurn(
    [
      ...prompt,
      {
        role: "assistant",
        content: calls.map(({ toolCallId, toolName, input }) => ({
          type: "tool-call" as const,
          toolCallId,
          toolName,
          input: JSON.parse(input),
        })),
      },
      {
        role: "tool",
        content: calls.map(({ toolCallId, toolName }) => ({
          type: "tool-result" as const,
          toolCallId,
          toolName,
          output: { type: "json" as const, value: { acknowledged: true } },
        })),
      },
    ],
    ran,
  );
};

describe("createFixtureAdapter", () => {
  it("renders validated reference input as Markdown links without echoing saved titles", async () => {
    const url = "https://linear.app/example/issue/DEMO-123/fixture-issue#comment-one&two";
    const input = renderAgentDocument({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "externalReference",
              attrs: {
                provider: "linear",
                identifier: "DEMO-123",
                url,
                title: 'Saved "title" <Mention />',
              },
            },
          ],
        },
      ],
    });
    const { stream } = await createFixtureAdapter()("fixture:echo").doStream({
      prompt: [{ role: "user", content: [{ type: "text", text: input }] }],
    });
    const text = (await drain(stream))
      .flatMap((part) => (part.type === "text-delta" ? [part.delta] : []))
      .join("");

    expect(text).toBe(`You said:\n\n> [DEMO-123](<${url}>)`);
  });

  it.each([
    ["https://github.com/acme/repo", "acme/repo"],
    ["https://github.com/acme/repo/pull/123", "acme/repo#123"],
    ["https://github.com/acme/repo/actions/workflows/ci.yml", "acme/repo/actions/workflows/ci.yml"],
    ["https://github.com/acme/repo/actions/runs/456", "acme/repo/actions/runs/456"],
    ["https://github.com/acme/repo/actions/runs/456/job/789", "acme/repo/actions/runs/456/job/789"],
  ])(
    "preserves GitHub references through prompt serialization and fixture replies: %s",
    async (url, identifier) => {
      const input = renderAgentDocument({
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              {
                type: "externalReference",
                attrs: { provider: "github", identifier, url, title: "Saved title" },
              },
            ],
          },
        ],
      });
      const { stream } = await createFixtureAdapter()("fixture:echo").doStream({
        prompt: [{ role: "user", content: [{ type: "text", text: input }] }],
      });
      const text = (await drain(stream))
        .flatMap((part) => (part.type === "text-delta" ? [part.delta] : []))
        .join("");

      expect(input).toBe(
        `<Reference kind="github" provider="github" identifier="${identifier}" title="Saved title" url="${url}" stale="true" />`,
      );
      expect(text).toBe(`You said:\n\n> [${identifier}](<${url}>)`);
    },
  );

  it.each([
    '<Reference kind="linear" provider="linear" identifier="DEMO-123" url="javascript:alert(1)" stale="true" />',
    '<Reference kind="linear" provider="linear" identifier="DEMO-123" url="https://linear.app/example/issue/DEMO-456" stale="true" />',
    '<Reference kind="github" provider="github" identifier="DEMO-123" url="https://linear.app/example/issue/DEMO-123" stale="true" />',
    '<Reference kind="linear" provider="linear" identifier="DEMO-123" url="https://linear.app.evil.test/example/issue/DEMO-123" stale="true" />',
  ])("does not manufacture a link from an invalid reference: %s", async (input) => {
    const { stream } = await createFixtureAdapter()("fixture:echo").doStream({
      prompt: [{ role: "user", content: [{ type: "text", text: input }] }],
    });
    const text = (await drain(stream))
      .flatMap((part) => (part.type === "text-delta" ? [part.delta] : []))
      .join("");

    expect(text).toBe(`You said:\n\n> ${input}`);
  });

  it("echoes the prompt with reasoning and a finish part", async () => {
    const model = createFixtureAdapter()("fixture:echo");
    const { stream } = await model.doStream(CALL_OPTIONS);
    const parts = await drain(stream);
    const text = parts.map((part) => (part.type === "text-delta" ? part.delta : "")).join("");

    expect(parts[0]?.type).toBe("stream-start");
    expect(parts.at(-1)?.type).toBe("finish");
    expect(parts.some((part) => part.type === "reasoning-delta")).toBe(true);
    expect(text).toContain("Summarise the billing changes.");
  });

  it("echoes what the sender wrote, not the sender block", async () => {
    const model = createFixtureAdapter()("fixture:echo");
    const { stream } = await model.doStream({
      prompt: [
        {
          role: "user",
          content: [
            {
              type: "text",
              text: `${SYSTEM_METADATA_OPEN_TAG}\nsender: Ada Lovelace\n${SYSTEM_METADATA_CLOSE_TAG}\n\nShip it.`,
            },
          ],
        },
      ],
    } as LanguageModelV4CallOptions);
    const text = (await drain(stream))
      .map((part) => (part.type === "text-delta" ? part.delta : ""))
      .join("");

    expect(text).toBe("You said:\n\n> Ship it.");
  });

  it("echoes the message before a compaction request instead of the request", async () => {
    const model = createFixtureAdapter()("fixture:echo");
    const { stream } = await model.doStream({
      prompt: [
        { role: "user", content: [{ type: "text", text: "Ship it." }] },
        {
          role: "user",
          content: [
            {
              type: "text",
              text: `<${SYSTEM_MESSAGE_TAG} kind="${COMPACTION_REQUEST_KIND}">\nCompact now.\n</${SYSTEM_MESSAGE_TAG}>`,
            },
          ],
        },
      ],
    } as LanguageModelV4CallOptions);
    const text = (await drain(stream))
      .flatMap((part) => (part.type === "text-delta" ? [part.delta] : []))
      .join("");

    expect(text).toBe("You said:\n\n> Ship it.");
  });

  it("alternates the flaky stream between an overload and a recovery", async () => {
    const model = createFixtureAdapter()("fixture:flaky");

    const first = await model.doStream(CALL_OPTIONS);
    const failure = await drain(first.stream).then(
      () => null,
      (error: unknown) => error,
    );

    expect(APICallError.isInstance(failure)).toBe(true);
    expect(failure).toMatchObject({ statusCode: 529, isRetryable: false });

    const second = await createFixtureAdapter()("fixture:flaky").doStream(CALL_OPTIONS);
    const text = (await drain(second.stream))
      .map((part) => (part.type === "text-delta" ? part.delta : ""))
      .join("");

    expect(text).toContain("Recovered after the overload.");
  });

  it("emits a pending multi-choice tool call from the question fixture", async () => {
    const model = createFixtureAdapter()("fixture:question");
    const { stream } = await model.doStream(CALL_OPTIONS);
    const parts = await drain(stream);

    const [toolCall] = parts.flatMap((part) => (part.type === "tool-call" ? [part] : []));
    expect(toolCall).toMatchObject({ toolName: "multiChoice" });
    expect(parts.at(-1)).toMatchObject({ finishReason: { unified: "tool-calls" } });

    const input = JSON.parse(toolCall?.input ?? "{}") as {
      questions: { title: string; replies: { reply: string; replySubtitle: string }[] }[];
    };
    expect(input.questions).toHaveLength(1);
    expect(input.questions[0]?.title).toBe("Which environment should I target?");
    expect(input.questions[0]?.replies.length).toBeGreaterThanOrEqual(2);
  });

  it("always errors the error fixture's stream", async () => {
    const adapter = createFixtureAdapter();
    const model = adapter("fixture:error");

    for (const attempt of [1, 2, 3]) {
      const { stream } = await model.doStream(CALL_OPTIONS);
      const failure = await drain(stream).then(
        () => null,
        (error: unknown) => error,
      );

      expect(APICallError.isInstance(failure), `attempt ${attempt}`).toBe(true);
    }
  });
});

describe("fixture:long-coding-turn", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("is registered beside the other fixture models", () => {
    expect(UserModelCredentials.FIXTURE_MODEL_DETAILS).toContainEqual(
      expect.objectContaining({
        provider: "AnthropicClaudeCode",
        id: "fixture:long-coding-turn",
        displayName: "Fixture: Long coding turn",
      }),
    );
  });

  it("streams forty headed reasoning and tool steps, then one markdown answer", async () => {
    const startedAt = Date.now();
    const steps = await runLongTurn(LONG_TURN_PROMPT);
    const elapsed = Date.now() - startedAt;
    const toolSteps = steps.slice(0, -1);
    const answer = visibleText(steps.at(-1) ?? []);
    const calls = toolSteps.flatMap(toolCalls);
    const toolNames = calls.map(({ toolName }) => toolName);

    expect(steps).toHaveLength(41);
    expect(toolSteps.map(partShape)).toEqual(
      Array.from({ length: 40 }, (_, index) =>
        WRAP_UP_STEPS.includes(index + 1) ? WRAP_UP_STEP_SHAPE : TOOL_STEP_SHAPE,
      ),
    );
    expect(partShape(steps.at(-1) ?? [])).toEqual([
      "stream-start",
      "text-start",
      "text-end",
      "finish",
    ]);
    expect(toolSteps.map((parts) => parts.at(-1))).toEqual(
      Array.from({ length: 40 }, () =>
        expect.objectContaining({ finishReason: { unified: "tool-calls", raw: "tool_use" } }),
      ),
    );
    expect(steps.at(-1)?.at(-1)).toMatchObject({
      type: "finish",
      finishReason: { unified: "stop" },
    });

    for (const parts of toolSteps) {
      const reasoning = reasoningText(parts);

      expect(reasoning).toMatch(/^\*\*[^*\n]+\*\*\n\n\S/);
      expect(reasoning.length).toBeGreaterThan(250);
      expect(reasoning.length).toBeLessThan(450);
    }

    for (const step of WRAP_UP_STEPS) {
      expect(visibleText(toolSteps[step - 1] ?? []).length).toBeGreaterThan(20);
    }

    expect(new Set(toolNames)).toEqual(new Set(Object.keys(TOOL_INPUT_DECODERS)));
    expect(toolNames.every((name, index) => name !== toolNames[index - 1])).toBe(true);

    for (const { toolName, input } of calls) {
      expect(() => TOOL_INPUT_DECODERS[toolName]?.(JSON.parse(input))).not.toThrow();
    }

    const tsBlock = /```ts\n([\s\S]*?)\n```/.exec(answer)?.[1] ?? "";
    const bashBlock = /```bash\n([\s\S]*?)\n```/.exec(answer)?.[1] ?? "";

    expect(answer).toMatch(/^## /);
    expect(answer).toMatch(/^- \*\*/m);
    expect(answer).toMatch(/^\| --- \| --- \| --- \|$/m);
    expect(answer.split("\n").filter((line) => line.startsWith("|"))).toHaveLength(7);
    expect(tsBlock.split("\n").length).toBeGreaterThanOrEqual(25);
    expect(bashBlock.split("\n")).toHaveLength(5);
    expect(answer.length).toBeGreaterThan(1800);
    expect(elapsed).toBeGreaterThanOrEqual(60_000);
    expect(elapsed).toBeLessThanOrEqual(120_000);
  }, 30_000);

  it("starts the chain again after a new user message", async () => {
    const parts = await streamLongTurnStep([
      ...LONG_TURN_PROMPT,
      {
        role: "assistant",
        content: [
          { type: "tool-call", toolCallId: "fixturelongturn1", toolName: "SetTodos", input: {} },
        ],
      },
      {
        role: "tool",
        content: [
          {
            type: "tool-result",
            toolCallId: "fixturelongturn1",
            toolName: "SetTodos",
            output: { type: "json", value: { acknowledged: true } },
          },
        ],
      },
      { role: "user", content: [{ type: "text", text: "Run it again." }] },
    ]);

    expect(partShape(parts)).toEqual(TOOL_STEP_SHAPE);
    expect(toolCalls(parts)).toMatchObject([
      { toolCallId: "fixturelongturn1", toolName: "SetTodos" },
    ]);
  });

  it("replays the same turn on every run", async () => {
    const first = await runLongTurn(LONG_TURN_PROMPT);
    const second = await runLongTurn(LONG_TURN_PROMPT);

    expect(second).toEqual(first);
  }, 30_000);
});
