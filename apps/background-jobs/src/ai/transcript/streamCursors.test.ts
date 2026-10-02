import type { UIMessage, UIMessageChunk } from "ai";
import { describe, expect, it } from "@effect/vitest";
import { readUIMessageStream } from "ai";
import { Array, Chunk, Effect, Option, pipe, Schema, Stream } from "effect";
import { stampStreamCursors } from "./streamCursors";

const StreamCursor = Schema.Struct({
  type: Schema.Literal("data-streamCursor"),
  transient: Schema.Literal(true),
  data: Schema.Struct({
    messageId: Schema.String,
    step: Schema.Number,
    partIndex: Schema.Number,
  }),
});

const isCursor = Schema.is(StreamCursor);

const Probe = Schema.Struct({ probe: Schema.Number });

const chunkReadable = (chunks: ReadonlyArray<UIMessageChunk>) =>
  new ReadableStream<UIMessageChunk>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });

const stamp = (chunks: ReadonlyArray<UIMessageChunk>, seed?: UIMessage) =>
  stampStreamCursors({
    stream: Stream.fromIterable(chunks),
    seed: seed === undefined ? undefined : { messageId: seed.id, parts: seed.parts },
  }).pipe(Stream.runCollect, Effect.map(Chunk.toReadonlyArray));

const sdkSnapshots = (chunks: ReadonlyArray<UIMessageChunk>, seed?: UIMessage) =>
  Stream.fromAsyncIterable(
    readUIMessageStream({
      stream: chunkReadable(chunks),
      message: seed === undefined ? undefined : structuredClone(seed),
    }),
    (error) => error,
  ).pipe(Stream.runCollect, Effect.map(Chunk.toReadonlyArray));

const cursorsOf = (stamped: ReadonlyArray<UIMessageChunk>) =>
  Array.filterMap(stamped, (chunk) => (isCursor(chunk) ? Option.some(chunk.data) : Option.none()));

const stepStartCount = (message: UIMessage) =>
  Array.filter(message.parts, ({ type }) => type === "step-start").length;

const expectSdkParity = (chunks: ReadonlyArray<UIMessageChunk>, seed?: UIMessage) =>
  Effect.gen(function* () {
    const stamped = yield* stamp(chunks, seed);
    const probed = Array.map(
      stamped,
      (chunk, index): UIMessageChunk =>
        isCursor(chunk) ? { type: "message-metadata", messageMetadata: { probe: index } } : chunk,
    );
    const snapshots = yield* sdkSnapshots(probed, seed);
    const observed = Array.filterMap(stamped, (chunk, index) =>
      isCursor(chunk)
        ? Option.some(
            pipe(
              Array.findFirst(snapshots, ({ metadata }) =>
                Option.exists(
                  Schema.decodeUnknownOption(Probe)(metadata),
                  ({ probe }) => probe === index,
                ),
              ),
              Option.map((message) => ({
                messageId: message.id,
                step: stepStartCount(message),
                partIndex: message.parts.length,
              })),
              Option.getOrNull,
            ),
          )
        : Option.none(),
    );
    const placed = stamped.every(
      (chunk, index) =>
        (chunk.type !== "start" || isCursor(stamped[index + 1])) &&
        (chunk.type !== "start-step" || isCursor(stamped[index - 1])),
    );

    expect(placed).toBe(true);
    expect(cursorsOf(stamped)).toHaveLength(
      Array.filter(chunks, ({ type }) => type === "start" || type === "start-step").length,
    );
    expect(observed).toStrictEqual(cursorsOf(stamped));

    return cursorsOf(stamped);
  });

const text = (id: string, delta: string): ReadonlyArray<UIMessageChunk> => [
  { type: "text-start", id },
  { type: "text-delta", id, delta },
  { type: "text-end", id },
];

const TOOL_TURN: ReadonlyArray<UIMessageChunk> = [
  { type: "start", messageId: "reply-tools" },
  { type: "start-step" },
  { type: "reasoning-start", id: "reasoning-1" },
  { type: "reasoning-delta", id: "reasoning-1", delta: "**Planning**" },
  { type: "reasoning-end", id: "reasoning-1" },
  { type: "tool-input-start", toolCallId: "search-1", toolName: "SearchConnectorTools" },
  { type: "tool-input-delta", toolCallId: "search-1", inputTextDelta: '{"query":' },
  { type: "tool-input-delta", toolCallId: "search-1", inputTextDelta: '"linear"}' },
  {
    type: "tool-input-available",
    toolCallId: "search-1",
    toolName: "SearchConnectorTools",
    input: { query: "linear" },
  },
  { type: "tool-output-available", toolCallId: "search-1", output: { tools: [] } },
  { type: "finish-step" },
  { type: "start-step" },
  ...text("text-1", "Found it."),
  {
    type: "tool-input-available",
    toolCallId: "read-1",
    toolName: "ReadFile",
    input: { path: "src/index.ts" },
  },
  { type: "tool-output-error", toolCallId: "read-1", errorText: "Missing file" },
  { type: "tool-input-start", toolCallId: "lookup-1", toolName: "lookup", dynamic: true },
  {
    type: "tool-input-available",
    toolCallId: "lookup-1",
    toolName: "lookup",
    input: {},
    dynamic: true,
  },
  {
    type: "tool-input-error",
    toolCallId: "broken-1",
    toolName: "ReadFile",
    input: "{",
    errorText: "Invalid input",
  },
  {
    type: "tool-input-error",
    toolCallId: "read-1",
    toolName: "ReadFile",
    input: {},
    errorText: "Still missing",
  },
  { type: "source-url", sourceId: "source-1", url: "https://example.com" },
  { type: "source-document", sourceId: "source-2", mediaType: "text/plain", title: "Notes" },
  { type: "file", url: "data:text/plain;base64,aGk=", mediaType: "text/plain" },
  { type: "reasoning-file", url: "data:text/plain;base64,aGk=", mediaType: "text/plain" },
  { type: "custom", kind: "provider.marker" },
  { type: "finish-step" },
  { type: "start-step" },
  { type: "tool-input-start", toolCallId: "search-1", toolName: "SearchConnectorTools" },
  {
    type: "tool-input-available",
    toolCallId: "search-1",
    toolName: "SearchConnectorTools",
    input: { query: "again" },
  },
  { type: "tool-output-available", toolCallId: "search-1", output: { tools: [] } },
  { type: "finish-step" },
  { type: "start-step" },
  { type: "finish-step" },
  { type: "finish" },
];

const DATA_TURN: ReadonlyArray<UIMessageChunk> = [
  { type: "start", messageId: "reply-data" },
  { type: "start-step" },
  { type: "data-agentError", id: "agent-error", data: { phase: "retrying" } },
  { type: "data-agentError", id: "agent-error", data: { phase: "retrying", attempt: 2 } },
  { type: "data-progress", data: { note: "one" } },
  { type: "data-progress", data: { note: "two" } },
  { type: "data-progress", id: "agent-error", data: { note: "three" } },
  { type: "data-ping", transient: true, data: {} },
  { type: "finish-step" },
  { type: "start-step" },
  { type: "data-agentError", id: "agent-error", data: { phase: "failed" } },
  { type: "data-note", id: "note-1", data: {} },
  { type: "finish-step" },
  { type: "start-step" },
  { type: "finish-step" },
  { type: "finish" },
];

const RESET_TURN: ReadonlyArray<UIMessageChunk> = [
  { type: "start", messageId: "reply-reset" },
  { type: "start-step" },
  ...text("text-1", "Kept."),
  { type: "finish-step" },
  { type: "start-step" },
  { type: "data-note", id: "note-1", data: {} },
  { type: "tool-input-available", toolCallId: "call-1", toolName: "ReadFile", input: {} },
  ...text("text-2", "Discarded."),
  { type: "reset-step" },
  { type: "data-note", id: "note-1", data: {} },
  { type: "tool-input-available", toolCallId: "call-1", toolName: "ReadFile", input: {} },
  { type: "finish-step" },
  { type: "start-step" },
  { type: "finish-step" },
  { type: "finish" },
];

const SPLIT_TURN: ReadonlyArray<UIMessageChunk> = [
  { type: "start", messageId: "segment-a" },
  { type: "start-step" },
  ...text("text-1", "Before the steer."),
  { type: "finish-step" },
  { type: "finish" },
  {
    type: "start",
    messageId: "segment-b",
    messageMetadata: { timing: { startedAt: 1000, steps: [] } },
  },
  { type: "start-step" },
  ...text("text-2", "After the steer."),
  { type: "finish-step" },
  { type: "start-step" },
  { type: "finish-step" },
  { type: "finish" },
];

const RETRIED_TURN: ReadonlyArray<UIMessageChunk> = [
  { type: "start", messageId: "reply-retried" },
  { type: "start-step" },
  ...text("text-1", "First attempt."),
  { type: "finish-step" },
  { type: "start", messageId: "reply-retried" },
  { type: "start-step" },
  { type: "finish-step" },
  { type: "finish" },
];

const SEED = {
  id: "reply-seeded",
  role: "assistant",
  parts: [
    { type: "step-start" },
    { type: "text", text: "Which one?", state: "done" },
    {
      type: "tool-multiChoice",
      toolCallId: "choice-1",
      state: "output-available",
      input: {},
      output: {},
    },
    { type: "data-agentError", id: "agent-error", data: { phase: "retrying" } },
  ],
} as UIMessage;

const SEEDED_TURN: ReadonlyArray<UIMessageChunk> = [
  { type: "start", messageId: "reply-seeded" },
  { type: "data-agentError", id: "agent-error", data: { phase: "failed" } },
  { type: "tool-input-available", toolCallId: "choice-1", toolName: "multiChoice", input: {} },
  { type: "start-step" },
  ...text("text-1", "Continuing."),
  { type: "finish-step" },
  { type: "start-step" },
  { type: "finish-step" },
  { type: "finish" },
];

const REWRITE_TURN: ReadonlyArray<UIMessageChunk> = [
  { type: "start", messageId: "reply-rewrite" },
  { type: "start-step" },
  { type: "data-agentError", id: "agent-error", data: { phase: "retrying" } },
  ...text("text-1", "Retrying."),
  { type: "finish-step" },
  { type: "start-step" },
  ...text("text-2", "Recovered."),
  { type: "data-agentError", id: "agent-error", data: { phase: "failed" } },
  ...text("text-3", "Failed after all."),
  { type: "finish-step" },
  { type: "start-step" },
  ...text("text-4", "Done."),
  { type: "finish-step" },
  { type: "finish" },
];

interface ResumePoint {
  readonly messageId: string;
  readonly step: number;
}

const isAgentErrorWith = (phase: string) => (chunk: UIMessageChunk) =>
  chunk.type === "data-agentError" &&
  Schema.is(Schema.Struct({ phase: Schema.Literal(phase) }))(chunk.data);

const resumeSlice = (stamped: ReadonlyArray<UIMessageChunk>, { messageId, step }: ResumePoint) => {
  const from = Array.findFirstIndex(
    stamped,
    (chunk) => isCursor(chunk) && chunk.data.messageId === messageId && chunk.data.step >= step,
  );

  return Option.match(from, {
    onNone: () => [],
    onSome: (index) => [
      ...Array.filter(Array.take(stamped, index), ({ type }) => type === "start"),
      ...Array.drop(stamped, index),
    ],
  });
};

const expectResumedParity = (slice: ReadonlyArray<UIMessageChunk>) =>
  Effect.gen(function* () {
    const [first] = cursorsOf(slice);
    const base = first?.partIndex ?? 0;
    const probed = Array.map(
      slice,
      (chunk, index): UIMessageChunk =>
        isCursor(chunk) ? { type: "message-metadata", messageMetadata: { probe: index } } : chunk,
    );
    const snapshots = yield* sdkSnapshots(probed);
    const observed = Array.filterMap(slice, (chunk, index) =>
      isCursor(chunk)
        ? Array.findFirst(snapshots, ({ metadata }) =>
            Option.exists(
              Schema.decodeUnknownOption(Probe)(metadata),
              ({ probe }) => probe === index,
            ),
          ).pipe(Option.map((message) => base + message.parts.length))
        : Option.none(),
    );

    expect(observed).toStrictEqual(Array.map(cursorsOf(slice), ({ partIndex }) => partIndex));

    return snapshots.at(-1);
  });

describe("stampStreamCursors", () => {
  it.effect("inserts transient cursors after each start and before each start-step", () =>
    Effect.gen(function* () {
      const stamped = yield* stamp([
        { type: "start", messageId: "reply-1" },
        { type: "start-step" },
        ...text("text-1", "Hello."),
        { type: "finish-step" },
        { type: "finish" },
      ]);

      expect(Array.map(stamped, ({ type }) => type)).toStrictEqual([
        "start",
        "data-streamCursor",
        "data-streamCursor",
        "start-step",
        "text-start",
        "text-delta",
        "text-end",
        "finish-step",
        "finish",
      ]);
      expect(stamped[1]).toStrictEqual({
        type: "data-streamCursor",
        transient: true,
        data: { messageId: "reply-1", step: 0, partIndex: 0 },
      });
    }),
  );

  it.effect("matches the SDK's parts across text, reasoning, tools, sources and files", () =>
    Effect.gen(function* () {
      const cursors = yield* expectSdkParity(TOOL_TURN);

      expect(cursors.at(-1)).toStrictEqual({ messageId: "reply-tools", step: 3, partIndex: 15 });
    }),
  );

  it.effect("counts data parts by type and id, and ignores transient ones", () =>
    Effect.gen(function* () {
      const cursors = yield* expectSdkParity(DATA_TURN);

      expect(Array.map(cursors, ({ step, partIndex }) => [step, partIndex])).toStrictEqual([
        [0, 0],
        [0, 0],
        [1, 5],
        [2, 7],
      ]);
    }),
  );

  it.effect("drops the parts a reset step removes", () =>
    Effect.gen(function* () {
      const cursors = yield* expectSdkParity(RESET_TURN);

      expect(cursors.at(-1)).toStrictEqual({ messageId: "reply-reset", step: 2, partIndex: 5 });
    }),
  );

  it.effect("restarts the counters when a split starts a new message", () =>
    Effect.gen(function* () {
      const cursors = yield* expectSdkParity(SPLIT_TURN);

      expect(cursors).toStrictEqual([
        { messageId: "segment-a", step: 0, partIndex: 0 },
        { messageId: "segment-a", step: 0, partIndex: 0 },
        { messageId: "segment-b", step: 0, partIndex: 0 },
        { messageId: "segment-b", step: 0, partIndex: 0 },
        { messageId: "segment-b", step: 1, partIndex: 2 },
      ]);
    }),
  );

  it.effect("keeps counting when an attempt restarts the same message", () =>
    Effect.gen(function* () {
      const cursors = yield* expectSdkParity(RETRIED_TURN);

      expect(Array.map(cursors, ({ step, partIndex }) => [step, partIndex])).toStrictEqual([
        [0, 0],
        [0, 0],
        [1, 2],
        [1, 2],
      ]);
    }),
  );

  it.effect("continues a seeded message from its absolute step and part", () =>
    Effect.gen(function* () {
      const cursors = yield* expectSdkParity(SEEDED_TURN, SEED);

      expect(cursors).toStrictEqual([
        { messageId: "reply-seeded", step: 1, partIndex: 4 },
        { messageId: "reply-seeded", step: 1, partIndex: 4 },
        { messageId: "reply-seeded", step: 2, partIndex: 6 },
      ]);
    }),
  );

  it.effect("starts from zero when the stream opens a message other than the seed", () =>
    Effect.gen(function* () {
      const cursors = yield* expectSdkParity(
        [
          { type: "start", messageId: "reply-next" },
          { type: "start-step" },
          { type: "finish-step" },
          { type: "finish" },
        ],
        SEED,
      );

      expect(cursors).toStrictEqual([
        { messageId: "reply-next", step: 0, partIndex: 0 },
        { messageId: "reply-next", step: 0, partIndex: 0 },
      ]);
    }),
  );

  it.effect("drops a keyed data rewrite of a part streamed in an earlier step", () =>
    Effect.gen(function* () {
      const stamped = yield* stamp(DATA_TURN);

      expect(Array.some(stamped, isAgentErrorWith("failed"))).toBe(false);
      expect(Array.filter(stamped, isAgentErrorWith("retrying"))).toHaveLength(2);
      expect(Array.filter(stamped, ({ type }) => type === "data-note")).toHaveLength(1);
    }),
  );

  it.effect("drops a keyed data rewrite of a seeded part", () =>
    Effect.gen(function* () {
      const stamped = yield* stamp(SEEDED_TURN, SEED);

      expect(Array.some(stamped, ({ type }) => type === "data-agentError")).toBe(false);
    }),
  );

  it.effect("keeps a resumed reader's parts on the cursors across an earlier step's rewrite", () =>
    Effect.gen(function* () {
      const stamped = yield* stamp(REWRITE_TURN);
      const slice = resumeSlice(stamped, { messageId: "reply-rewrite", step: 1 });

      expect(Array.map(slice, ({ type }) => type)).toStrictEqual([
        "start",
        "data-streamCursor",
        "start-step",
        "text-start",
        "text-delta",
        "text-end",
        "text-start",
        "text-delta",
        "text-end",
        "finish-step",
        "data-streamCursor",
        "start-step",
        "text-start",
        "text-delta",
        "text-end",
        "finish-step",
        "finish",
      ]);
      expect(cursorsOf(slice)).toStrictEqual([
        { messageId: "reply-rewrite", step: 1, partIndex: 3 },
        { messageId: "reply-rewrite", step: 2, partIndex: 6 },
      ]);

      const resumed = yield* expectResumedParity(slice);

      expect(Array.map(resumed?.parts ?? [], ({ type }) => type)).toStrictEqual([
        "step-start",
        "text",
        "text",
        "step-start",
        "text",
      ]);
      expect(yield* expectSdkParity(REWRITE_TURN)).toStrictEqual([
        { messageId: "reply-rewrite", step: 0, partIndex: 0 },
        { messageId: "reply-rewrite", step: 0, partIndex: 0 },
        { messageId: "reply-rewrite", step: 1, partIndex: 3 },
        { messageId: "reply-rewrite", step: 2, partIndex: 6 },
      ]);
    }),
  );
});
