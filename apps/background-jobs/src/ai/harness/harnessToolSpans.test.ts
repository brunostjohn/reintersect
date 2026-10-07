import type { ToolSet } from "ai";
import type { HarnessStreamPart } from "./harnessStream";
import { describe, expect, it } from "@effect/vitest";
import {
  AiObservabilityTestLayer,
  PosthogTest,
  provideTestAiTrace,
} from "@reintersect/effect/test";
import { jsonSchema, tool } from "ai";
import { Chunk, Effect, identity, Predicate, Stream } from "effect";
import { observeHarnessBuiltinToolSpans, spanHarnessHostTools } from "./harnessToolSpans";

const TOKEN = "ghp_abcdefghijklmnopqrstuvwxyz0123456789";

const TOOL_FAILURE = Object.assign(
  new Error(
    JSON.stringify({
      error: { _tag: "CodingActionableError", message: "GitHub couldn't upload a file." },
    }),
  ),
  { name: "" },
);

const EMPTY_INPUT = jsonSchema({ type: "object", properties: {} });

const HOST_TOOLS: ToolSet = {
  Succeeds: tool({ description: "Succeeds", inputSchema: EMPTY_INPUT, execute: () => "done" }),
  Fails: tool({
    description: "Fails",
    inputSchema: EMPTY_INPUT,
    execute: () => Promise.reject<string>(TOOL_FAILURE),
  }),
  Streams: tool({
    description: "Streams",
    inputSchema: EMPTY_INPUT,
    execute: () => Stream.toAsyncIterable(Stream.make("first", "last")),
  }),
};

const STREAM_FAILURE = new Error("The command stream broke.");

const FAILING_STREAM_TOOLS: ToolSet = {
  StreamFails: tool({
    description: "StreamFails",
    inputSchema: EMPTY_INPUT,
    execute: () =>
      Stream.toAsyncIterable(Stream.concat(Stream.make("first"), Stream.fail(STREAM_FAILURE))),
  }),
};

const spanEvents = PosthogTest.pipe(
  Effect.flatMap((posthog) => posthog.getCapturedEvents),
  Effect.map((events) => events.filter((event) => event.event === "$ai_span")),
);

const execute = (tools: ToolSet, name: string, toolCallId: string): unknown => {
  const run: unknown = tools[name]?.execute;

  return Predicate.isFunction(run) ? run({}, { toolCallId, messages: [] }) : undefined;
};

describe("spanHarnessHostTools", () => {
  it.effect("captures a span per host tool call with its outcome and no bodies", () =>
    Effect.gen(function* () {
      const tools = yield* spanHarnessHostTools(HOST_TOOLS);

      const succeeded = yield* Effect.promise(() =>
        Promise.resolve(execute(tools, "Succeeds", "call-succeeds")),
      );
      const rejected = yield* Effect.promise(() =>
        Promise.resolve(execute(tools, "Fails", "call-fails")).then(
          () => undefined,
          (error: unknown) => error,
        ),
      );
      const streamed = yield* Stream.runCollect(
        Stream.fromAsyncIterable(
          execute(tools, "Streams", "call-streams") as AsyncIterable<unknown>,
          identity,
        ),
      );

      const spans = yield* spanEvents;

      expect(succeeded).toBe("done");
      expect(rejected).toBe(TOOL_FAILURE);
      expect(Chunk.toReadonlyArray(streamed)).toStrictEqual(["first", "last"]);
      expect(spans.map((span) => span.properties)).toMatchObject([
        {
          $ai_span_name: "Succeeds",
          $ai_span_id: "call-succeeds",
          $ai_parent_id: "trace-test",
          $ai_is_error: false,
          tool_source: "host",
        },
        {
          $ai_span_name: "Fails",
          $ai_span_id: "call-fails",
          $ai_is_error: true,
          $ai_error_type: "CodingActionableError",
          $ai_error: { tag: "CodingActionableError", message: "GitHub couldn't upload a file." },
        },
        { $ai_span_name: "Streams", $ai_span_id: "call-streams", $ai_is_error: false },
      ]);
      for (const span of spans) {
        expect(span.properties).not.toHaveProperty("$ai_input_state");
        expect(span.properties).not.toHaveProperty("$ai_output_state");
      }
    }).pipe(provideTestAiTrace(), Effect.provide(AiObservabilityTestLayer)),
  );

  it.effect("rejects a failing streaming tool with the tool's own error, not a wrapper", () =>
    Effect.gen(function* () {
      const tools = yield* spanHarnessHostTools(FAILING_STREAM_TOOLS);
      const iterable = execute(tools, "StreamFails", "call-stream-fails") as AsyncIterable<unknown>;

      const rejection = yield* Effect.promise(() => {
        const iterator = iterable[Symbol.asyncIterator]();

        return iterator.next().then(
          () => iterator.next().then(() => undefined, identity),
          () => undefined,
        );
      });
      const spans = yield* spanEvents;

      expect(rejection).toBe(STREAM_FAILURE);
      expect(spans.map((span) => span.properties)).toMatchObject([
        { $ai_span_name: "StreamFails", $ai_span_id: "call-stream-fails", $ai_is_error: true },
      ]);
    }).pipe(provideTestAiTrace(), Effect.provide(AiObservabilityTestLayer)),
  );

  it.effect("leaves the tools untouched without AI observability", () =>
    Effect.gen(function* () {
      const tools = yield* spanHarnessHostTools(HOST_TOOLS);

      expect(tools).toStrictEqual(HOST_TOOLS);
    }),
  );
});

describe("observeHarnessBuiltinToolSpans", () => {
  it.effect("captures built-in tool calls once with a redacted error and no bodies", () =>
    Effect.gen(function* () {
      const parts = [
        {
          type: "tool-call",
          toolCallId: "bash-1",
          toolName: "Bash",
          input: { command: "cat .env" },
          providerExecuted: true,
        },
        {
          type: "tool-call",
          toolCallId: "host-1",
          toolName: "CommitChanges",
          input: {},
          providerExecuted: false,
        },
        { type: "tool-result", toolCallId: "host-1", toolName: "CommitChanges", output: "ok" },
        {
          type: "tool-error",
          toolCallId: "bash-1",
          toolName: "Bash",
          error: `Exit code 1 token=${TOKEN}`,
          providerExecuted: true,
        },
        {
          type: "tool-call",
          toolCallId: "read-1",
          toolName: "Read",
          input: { file_path: "/workspace/notes.md" },
          providerExecuted: true,
        },
        {
          type: "tool-result",
          toolCallId: "read-1",
          toolName: "Read",
          output: "partial body",
          preliminary: true,
        },
        { type: "tool-result", toolCallId: "read-1", toolName: "Read", output: "file body" },
      ] as unknown as ReadonlyArray<HarnessStreamPart>;

      const forwarded = yield* Stream.runCollect(
        observeHarnessBuiltinToolSpans(Stream.fromIterable(parts)),
      );
      const spans = yield* spanEvents;

      expect(Chunk.toReadonlyArray(forwarded)).toStrictEqual(parts);
      expect(spans.map((span) => span.properties)).toMatchObject([
        {
          $ai_span_name: "Bash",
          $ai_span_id: "bash-1",
          $ai_is_error: true,
          $ai_error: { message: "Exit code 1 token=[Redacted]" },
          tool_source: "builtin",
        },
        { $ai_span_name: "Read", $ai_span_id: "read-1", $ai_is_error: false },
      ]);
      expect(spans).toHaveLength(2);

      const serialized = JSON.stringify(spans);

      for (const body of [TOKEN, ".env", "notes.md", "file body", "partial body"]) {
        expect(serialized).not.toContain(body);
      }
    }).pipe(provideTestAiTrace(), Effect.provide(AiObservabilityTestLayer)),
  );
});
