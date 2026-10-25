import type { HarnessStreamPart } from "./harnessStream";
import { describe, expect, it } from "@effect/vitest";
import { ModelProvider } from "@reintersect/database";
import { Array, Cause, Chunk, Effect, Exit, Option, pipe, Ref, Stream } from "effect";
import { presentHarnessQuestions } from "./harnessQuestionStream";
import { redactHarnessParts } from "./harnessRedaction";
import {
  failOnHarnessErrors,
  raiseRawAboveStepStart,
  routeHarnessSideChannels,
  settleCompactionTurn,
} from "./harnessStream";

const SECRET = "hello-from-workspace";

const collect = <E>(
  parts: ReadonlyArray<HarnessStreamPart>,
  operator: (stream: Stream.Stream<HarnessStreamPart>) => Stream.Stream<HarnessStreamPart, E>,
) => pipe(Stream.fromIterable(parts), operator, Stream.runCollect, Effect.map(Chunk.toArray));

const redact = (parts: ReadonlyArray<HarnessStreamPart>) =>
  collect(parts, redactHarnessParts([SECRET, "bridge-token-value"]));

const joinedText = (
  parts: ReadonlyArray<HarnessStreamPart>,
  type: "text-delta" | "reasoning-delta",
) =>
  pipe(
    parts,
    Array.filterMap((part) => (part.type === type ? Option.some(part.text) : Option.none())),
    Array.join(""),
  );

const toolCall = (toolName: string, input: unknown): HarnessStreamPart => ({
  type: "tool-call",
  toolCallId: "toolu_1",
  toolName,
  input,
  providerExecuted: true,
});

describe("redactHarnessParts", () => {
  it.effect("scrubs a secret split across text deltas and keeps the rest of the text", () =>
    Effect.gen(function* () {
      const parts = yield* redact([
        { type: "text-start", id: "t1" },
        { type: "text-delta", id: "t1", text: "1. `h" },
        { type: "text-delta", id: "t1", text: "ello-from-work" },
        { type: "text-delta", id: "t1", text: "space` and hel" },
        { type: "text-delta", id: "t1", text: "lo there" },
        { type: "text-end", id: "t1" },
      ]);

      expect(joinedText(parts, "text-delta")).toBe("1. `[Redacted]` and hello there");
      expect(JSON.stringify(parts)).not.toContain("ello-from-work");
      expect(parts.at(-1)).toStrictEqual({ type: "text-end", id: "t1" });
    }),
  );

  it.effect("scrubs reasoning deltas and flushes held text when the step ends", () =>
    Effect.gen(function* () {
      const parts = yield* redact([
        { type: "reasoning-start", id: "r1" },
        { type: "reasoning-delta", id: "r1", text: `the value is ${SECRET.slice(0, 8)}` },
        { type: "reasoning-delta", id: "r1", text: SECRET.slice(8) },
        { type: "reasoning-delta", id: "r1", text: " then hello" },
        {
          type: "finish-step",
          finishReason: "stop",
          rawFinishReason: "stop",
          usage: {} as never,
          response: {} as never,
          performance: {} as never,
          providerMetadata: undefined,
        },
      ]);

      expect(joinedText(parts, "reasoning-delta")).toBe("the value is [Redacted] then hello");
      expect(parts.at(-1)?.type).toBe("finish-step");
    }),
  );

  it.effect("flushes streamed tool input before the tool call it belongs to", () =>
    Effect.gen(function* () {
      const parts = yield* redact([
        { type: "tool-input-start", id: "toolu_1", toolName: "write", providerExecuted: true },
        { type: "tool-input-delta", id: "toolu_1", delta: '{"content": "echo hello-fr' },
        { type: "tool-input-delta", id: "toolu_1", delta: 'om-workspace", "note": "hel' },
        toolCall("write", { content: `echo ${SECRET}`, note: "hel" }),
        { type: "tool-input-end", id: "toolu_1" },
      ]);

      const streamedInput = pipe(
        parts,
        Array.filterMap((part) =>
          part.type === "tool-input-delta" ? Option.some(part.delta) : Option.none(),
        ),
        Array.join(""),
      );

      expect(streamedInput).toBe('{"content": "echo [Redacted]", "note": "hel');
      expect(parts.map(({ type }) => type)).toStrictEqual([
        "tool-input-start",
        "tool-input-delta",
        "tool-input-delta",
        "tool-input-delta",
        "tool-call",
        "tool-input-end",
      ]);
      expect(parts[3]).toStrictEqual({ type: "tool-input-delta", id: "toolu_1", delta: "hel" });
      expect(parts[4]).toMatchObject({ input: { content: "echo [Redacted]", note: "hel" } });
    }),
  );

  it.effect("holds back streamed command input and scrubs secret patterns from commands", () =>
    Effect.gen(function* () {
      const parts = yield* redact([
        { type: "tool-input-start", id: "toolu_1", toolName: "bash", providerExecuted: true },
        { type: "tool-input-delta", id: "toolu_1", delta: '{"command": "export api_key=' },
        { type: "tool-input-delta", id: "toolu_1", delta: 'abc123"}' },
        { type: "tool-input-end", id: "toolu_1" },
        toolCall("bash", { command: "export api_key=abc123 && cat .env" }),
        {
          type: "tool-result",
          toolCallId: "toolu_1",
          toolName: "bash",
          input: { command: "cat .env" },
          output: {
            stdout: "REMOTE=https://reader:pass@git.example.com/app.git\npassword=hunter22\n",
          },
        },
        {
          type: "tool-result",
          toolCallId: "toolu_2",
          toolName: "read",
          input: { file_path: "config.ts" },
          output: { content: "const password = 'hunter22';" },
        },
      ]);

      expect(parts.map(({ type }) => type)).toStrictEqual([
        "tool-input-start",
        "tool-input-end",
        "tool-call",
        "tool-result",
        "tool-result",
      ]);
      expect(parts[2]).toMatchObject({
        input: { command: "export api_key=[Redacted] && cat .env" },
      });
      expect(parts[3]).toMatchObject({
        output: {
          stdout: "REMOTE=https://[Redacted]@git.example.com/app.git\npassword=[Redacted]\n",
        },
      });
      expect(parts[4]).toMatchObject({ output: { content: "const password = 'hunter22';" } });
    }),
  );

  it.effect("scrubs secret patterns from error text and strips NUL characters", () =>
    Effect.gen(function* () {
      const parts = yield* redact([
        {
          type: "tool-result",
          toolCallId: "toolu_1",
          toolName: "read",
          input: { file_path: "binary.dat" },
          output: { content: "a\u0000b" },
        },
        { type: "text-delta", id: "t1", text: "c\u0000d" },
        { type: "text-end", id: "t1" },
        { type: "error", error: new Error("request failed with token=abc123xyz") },
      ]);

      expect(JSON.stringify(parts)).not.toContain("\\u0000");
      expect(parts[0]).toMatchObject({ output: { content: "ab" } });
      expect(parts[1]).toStrictEqual({ type: "text-delta", id: "t1", text: "cd" });
      expect(parts[3]).toStrictEqual({
        type: "error",
        error: { name: "Error", message: "request failed with token=[Redacted]" },
      });
    }),
  );

  it.effect("scrubs nested tool results, tool errors, error parts and raw parts", () =>
    Effect.gen(function* () {
      const parts = yield* redact([
        {
          type: "tool-result",
          toolCallId: "toolu_1",
          toolName: "bash",
          input: { command: "printenv" },
          output: { stdout: `GREETING=${SECRET}`, lines: [{ text: "token bridge-token-value" }] },
        },
        {
          type: "tool-error",
          toolCallId: "toolu_2",
          toolName: "read",
          input: { file_path: `/reintersect/${SECRET}.txt` },
          error: new Error(`could not read ${SECRET}`),
          providerExecuted: true,
        },
        { type: "error", error: new Error("bridge failed with bridge-token-value") },
        {
          type: "raw",
          rawValue: {
            type: "user",
            message: { content: [{ type: "tool_result", content: `echo ${SECRET}` }] },
          },
        },
      ]);

      expect(parts).toStrictEqual([
        {
          type: "tool-result",
          toolCallId: "toolu_1",
          toolName: "bash",
          input: { command: "printenv" },
          output: { stdout: "GREETING=[Redacted]", lines: [{ text: "token [Redacted]" }] },
        },
        {
          type: "tool-error",
          toolCallId: "toolu_2",
          toolName: "read",
          input: { file_path: "/reintersect/[Redacted].txt" },
          error: { name: "Error", message: "could not read [Redacted]" },
          providerExecuted: true,
        },
        { type: "error", error: { name: "Error", message: "bridge failed with [Redacted]" } },
        {
          type: "raw",
          rawValue: {
            type: "user",
            message: { content: [{ type: "tool_result", content: "echo [Redacted]" }] },
          },
        },
      ]);
    }),
  );

  it.effect("leaves values too short to be treated as secrets alone", () =>
    Effect.gen(function* () {
      const parts = yield* collect(
        [
          { type: "text-delta", id: "t1", text: "port 80" },
          { type: "text-end", id: "t1" },
        ],
        redactHarnessParts(["80"]),
      );

      expect(parts).toStrictEqual([
        { type: "text-delta", id: "t1", text: "port 80" },
        { type: "text-end", id: "t1" },
      ]);
    }),
  );
});

describe("routeHarnessSideChannels", () => {
  it.effect("drops raw and compaction parts into their channels and keeps todo writes", () =>
    Effect.gen(function* () {
      const raws = yield* Ref.make<ReadonlyArray<unknown>>([]);
      const compactions = yield* Ref.make<ReadonlyArray<unknown>>([]);
      const todos = yield* Ref.make<ReadonlyArray<unknown>>([]);

      const todoCall = toolCall("TodoWrite", { todos: [{ content: "Ship it" }] });
      const planCall: HarnessStreamPart = {
        type: "tool-call",
        toolCallId: "update_plan_turn_1_1",
        toolName: "update_plan",
        input: { plan: [{ step: "Ship it", status: "in_progress" }] },
        providerExecuted: true,
      };
      const parts = yield* collect(
        [
          { type: "raw", rawValue: { type: "system", subtype: "task_started" } },
          {
            type: "tool-call",
            toolCallId: "harness-compaction-1",
            toolName: "compaction",
            input: {},
            dynamic: true,
            providerExecuted: true,
          },
          {
            type: "tool-result",
            toolCallId: "harness-compaction-1",
            toolName: "compaction",
            input: {},
            output: { trigger: "manual", summary: "Earlier work" },
            dynamic: true,
            providerExecuted: true,
          },
          todoCall,
          planCall,
          { type: "text-delta", id: "t1", text: "done" },
        ],
        routeHarnessSideChannels({
          onRaw: (value) => Ref.update(raws, Array.append(value)),
          onCompaction: (output) => Ref.update(compactions, Array.append(output)),
          onTodos: (input) => Ref.update(todos, Array.append(input)),
        }),
      );

      expect(parts).toStrictEqual([
        todoCall,
        planCall,
        { type: "text-delta", id: "t1", text: "done" },
      ]);
      expect(yield* Ref.get(raws)).toStrictEqual([{ type: "system", subtype: "task_started" }]);
      expect(yield* Ref.get(compactions)).toStrictEqual([
        { trigger: "manual", summary: "Earlier work" },
      ]);
      expect(yield* Ref.get(todos)).toStrictEqual([
        { todos: [{ content: "Ship it" }] },
        { plan: [{ step: "Ship it", status: "in_progress" }] },
      ]);
    }),
  );

  it.effect("logs a failing channel and keeps streaming", () =>
    Effect.gen(function* () {
      const parts = yield* collect(
        [
          { type: "raw", rawValue: { type: "system" } },
          { type: "text-delta", id: "t1", text: "still here" },
        ],
        routeHarnessSideChannels({
          onRaw: () => Effect.fail("task row write failed"),
          onCompaction: () => Effect.void,
          onTodos: () => Effect.die("unexpected"),
        }),
      );

      expect(parts).toStrictEqual([{ type: "text-delta", id: "t1", text: "still here" }]);
    }),
  );
});

describe("presentHarnessQuestions", () => {
  const question = {
    allowPartialAnswers: true,
    questions: [
      {
        id: "question-1",
        question: "Which file?",
        header: "File",
        options: [
          { id: "option-1", label: "a.txt", description: "First" },
          { id: "option-2", label: "b.txt" },
        ],
        allowMultiple: true,
        allowFreeForm: true,
      },
    ],
  };

  it.effect("rewrites the question call into our question card under the same call id", () =>
    Effect.gen(function* () {
      const parts = yield* collect(
        [
          {
            type: "tool-input-start",
            id: "toolu_q",
            toolName: "askUserQuestions",
            providerExecuted: false,
          },
          { type: "tool-input-delta", id: "toolu_q", delta: '{"allowPartialAnswers": true' },
          { type: "tool-input-end", id: "toolu_q" },
          {
            type: "tool-call",
            toolCallId: "toolu_q",
            toolName: "askUserQuestions",
            input: question,
            providerExecuted: false,
          },
          { type: "tool-input-delta", id: "toolu_other", delta: "{}" },
        ],
        presentHarnessQuestions,
      );

      expect(parts).toStrictEqual([
        {
          type: "tool-call",
          toolCallId: "toolu_q",
          toolName: "multiChoice",
          providerExecuted: false,
          input: {
            questions: [
              {
                title: "Which file?",
                subtitle: "File",
                multiSelect: true,
                replies: [
                  { reply: "a.txt", replySubtitle: "First" },
                  { reply: "b.txt", replySubtitle: "" },
                ],
              },
            ],
          },
        },
        { type: "tool-input-delta", id: "toolu_other", delta: "{}" },
      ]);
    }),
  );

  it.effect("asks a question with fewer than two options as plain text", () =>
    Effect.gen(function* () {
      const parts = yield* collect(
        [
          {
            type: "tool-call",
            toolCallId: "toolu_q",
            toolName: "askUserQuestions",
            providerExecuted: false,
            input: {
              allowPartialAnswers: true,
              questions: [
                ...question.questions,
                {
                  id: "question-2",
                  question: "Anything else I should know?",
                  options: [{ id: "option-1", label: "No", description: "Carry on." }],
                },
              ],
            },
          },
        ],
        presentHarnessQuestions,
      );

      expect(parts).toStrictEqual([
        { type: "text-start", id: "toolu_q-question" },
        {
          type: "text-delta",
          id: "toolu_q-question",
          text: "Which file?\n- a.txt: First\n- b.txt\n\nAnything else I should know?\n- No: Carry on.",
        },
        { type: "text-end", id: "toolu_q-question" },
      ]);
    }),
  );

  it.effect("asks more questions than one card holds as plain text", () =>
    Effect.gen(function* () {
      const five = Array.makeBy(5, (index) => ({
        ...question.questions[0],
        id: `question-${index}`,
        question: `Question ${index + 1}?`,
      }));

      const parts = yield* collect(
        [toolCall("askUserQuestions", { allowPartialAnswers: true, questions: five })],
        presentHarnessQuestions,
      );

      expect(parts.map(({ type }) => type)).toStrictEqual(["text-start", "text-delta", "text-end"]);
      expect(parts[1]).toMatchObject({ text: expect.stringContaining("Question 5?") });
    }),
  );

  it.effect("drops the harness echo of an answered question and leaves unreadable input", () =>
    Effect.gen(function* () {
      const unreadable = toolCall("askUserQuestions", { questions: "nope" });

      const parts = yield* collect(
        [
          unreadable,
          {
            type: "tool-result",
            toolCallId: "toolu_1",
            toolName: "askUserQuestions",
            input: question,
            output: { action: "answered", answers: {} },
          },
        ],
        presentHarnessQuestions,
      );

      expect(parts).toStrictEqual([unreadable]);
    }),
  );
});

describe("settleCompactionTurn", () => {
  const unclosedStep: HarnessStreamPart = {
    type: "error",
    error: {
      name: "Error",
      message:
        "HarnessAgent: received terminal finish with unclosed step content. Harness adapters must emit `finish-step` before `finish`.",
    },
  };
  const compacted: HarnessStreamPart = {
    type: "tool-result",
    toolCallId: "harness-compaction-1",
    toolName: "compaction",
    input: {},
    output: { trigger: "manual", summary: "Earlier work" },
    dynamic: true,
    providerExecuted: true,
  };

  it.effect("ends a compaction turn cleanly on the unclosed-step error that follows it", () =>
    Effect.gen(function* () {
      expect(
        yield* collect([{ type: "start" }, compacted, unclosedStep], settleCompactionTurn),
      ).toStrictEqual([{ type: "start" }, compacted]);
    }),
  );

  it.effect("keeps that error when no compaction came first, and keeps any other error", () =>
    Effect.gen(function* () {
      const other: HarnessStreamPart = { type: "error", error: new Error("HTTP 401") };

      expect(yield* collect([unclosedStep], settleCompactionTurn)).toStrictEqual([unclosedStep]);
      expect(yield* collect([compacted, other], settleCompactionTurn)).toStrictEqual([
        compacted,
        other,
      ]);
    }),
  );
});

describe("raiseRawAboveStepStart", () => {
  const stepStart: HarnessStreamPart = { type: "start-step", request: {}, warnings: [] };
  const compacting: HarnessStreamPart = {
    type: "raw",
    rawValue: { type: "system", subtype: "status", status: "compacting" },
  };
  const rateLimit: HarnessStreamPart = { type: "raw", rawValue: { type: "rate_limit_event" } };
  const textStart: HarnessStreamPart = { type: "text-start", id: "t1" };

  it.effect("holds a step start behind the raw parts that follow it", () =>
    Effect.gen(function* () {
      expect(
        yield* collect(
          [{ type: "start" }, stepStart, compacting, rateLimit, textStart],
          raiseRawAboveStepStart,
        ),
      ).toStrictEqual([{ type: "start" }, compacting, rateLimit, stepStart, textStart]);
    }),
  );

  it.effect("releases a held step start when the stream ends", () =>
    Effect.gen(function* () {
      expect(yield* collect([stepStart, rateLimit], raiseRawAboveStepStart)).toStrictEqual([
        rateLimit,
        stepStart,
      ]);
      expect(yield* collect([stepStart, textStart], raiseRawAboveStepStart)).toStrictEqual([
        stepStart,
        textStart,
      ]);
    }),
  );
});

describe("failOnHarnessErrors", () => {
  it.effect("fails with the classified provider cause and keeps what came before", () =>
    Effect.gen(function* () {
      const emitted = yield* Ref.make<ReadonlyArray<HarnessStreamPart>>([]);

      const exit = yield* Stream.fromIterable<HarnessStreamPart>([
        { type: "text-delta", id: "t1", text: "working" },
        { type: "error", error: new Error("API Error: 429 rate_limit_error: slow down") },
        { type: "text-delta", id: "t1", text: "never" },
      ]).pipe(
        failOnHarnessErrors(ModelProvider.AnthropicClaudeCode),
        Stream.runForEach((part) => Ref.update(emitted, Array.append(part))),
        Effect.exit,
      );

      expect(yield* Ref.get(emitted)).toStrictEqual([
        { type: "text-delta", id: "t1", text: "working" },
      ]);
      expect(Exit.isFailure(exit)).toBe(true);

      const failure = Exit.isFailure(exit) ? Cause.failureOption(exit.cause) : Option.none();

      expect(Option.map(failure, (error) => [error._tag, error.cause._tag])).toStrictEqual(
        Option.some(["AiGenerationError", "AIProviderRateLimitedCause"]),
      );
    }),
  );

  it.effect("passes every other part through unchanged", () =>
    Effect.gen(function* () {
      const parts: ReadonlyArray<HarnessStreamPart> = [
        { type: "start" },
        { type: "raw", rawValue: { type: "stream_event" } },
        { type: "text-delta", id: "t1", text: "ok" },
      ];

      expect(yield* collect(parts, failOnHarnessErrors(ModelProvider.OpenAICodex))).toStrictEqual(
        parts,
      );
    }),
  );
});
