import type { InferUIMessageChunk } from "ai";
import type { AgentMessageTiming, AgentUIMessage } from "#exports/ai/index";
import { describe, expect, it } from "@effect/vitest";
import { ModelProvider, PrismaConnectionError, PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import {
  AiObservabilityTestLayer,
  PosthogTest,
  provideTestAiTrace,
} from "@reintersect/effect/test";
import { Array, Chunk, Effect, Layer, Option, Ref, Stream, TestClock } from "effect";
import { stampStreamCursors, TranscriptSealFailure } from "#ai/transcript/index";
import {
  armSegmentBoundary,
  disarmSegmentBoundary,
  type SegmentBoundaryReason,
  type SteerBoundarySignal,
  splitSteerSegments,
} from "./splitSteerSegments";

type UIChunk = InferUIMessageChunk<AgentUIMessage>;

const textChunks = (partId: string, text: string): UIChunk[] => [
  { type: "text-start", id: partId } as UIChunk,
  { type: "text-delta", id: partId, delta: text } as UIChunk,
  { type: "text-end", id: partId } as UIChunk,
];

const segmentA: UIChunk[] = [
  { type: "start", messageId: "assistant-a" } as UIChunk,
  { type: "start-step" } as UIChunk,
  ...textChunks("t1", "first thoughts"),
  { type: "finish-step" } as UIChunk,
];

const segmentB: UIChunk[] = [
  { type: "start-step" } as UIChunk,
  ...textChunks("t2", "answer after the steer"),
  { type: "finish-step" } as UIChunk,
  { type: "finish" } as UIChunk,
];

interface PrismaFixtureOptions {
  readonly droppedPlaceholderWrites?: number;
  readonly sealFails?: boolean;
}

const connectionFailure = new PrismaConnectionError({
  cause: new Prisma.PrismaClientKnownRequestError("Timed out fetching a connection", {
    code: "P2024",
    clientVersion: "7",
  }),
  operation: "upsert",
  model: "MemberAgentConversationAssistantMessage",
});

const prismaFixture = (options: PrismaFixtureOptions = {}) => {
  const messageUpserts: Record<string, unknown>[] = [];
  const segmentCreates: Record<string, unknown>[] = [];
  const seals: AgentUIMessage[] = [];
  const reopened: string[] = [];
  const order: string[] = [];
  const dropped = { remaining: options.droppedPlaceholderWrites ?? 0 };
  const prisma = Layer.succeed(PrismaService, {
    $executeRaw: () => Effect.succeed(1),
    $transaction: (effect: Effect.Effect<unknown>) => effect,
    memberAgentConversationAssistantMessage: {
      upsert: (args: Record<string, unknown>) =>
        Effect.suspend(() => {
          if (dropped.remaining > 0) {
            dropped.remaining -= 1;

            return Effect.fail(connectionFailure);
          }

          messageUpserts.push(args);
          order.push("placeholder");

          return Effect.succeed({});
        }),
    },
    memberAgentConversationAssistantSegment: {
      createMany: (args: Record<string, unknown>) =>
        Effect.sync(() => {
          segmentCreates.push(args);

          return { count: 2 };
        }),
    },
    memberAgentConversationEvent: {
      findFirst: () => Effect.succeed({ sortPath: "01AAAAAAAAAAAAAAAAAAAAAAAA" }),
      upsert: () =>
        Effect.succeed({
          id: "01AAAAAAAAAAAAAAAAAAAAAAAB",
          sortPath: "01AAAAAAAAAAAAAAAAAAAAAAAB",
        }),
      createMany: () => Effect.succeed({ count: 2 }),
    },
    memberAgentConversation: {
      update: () => Effect.succeed({}),
    },
  } as unknown as PrismaService);
  const writer = {
    step: () => Effect.void,
    seal: (message: AgentUIMessage) =>
      options.sealFails
        ? Effect.fail(
            new TranscriptSealFailure({ messageId: message.id, reason: "PrismaConnectionError" }),
          )
        : Effect.sync(() => {
            seals.push(message);
            order.push("seal");
          }),
    reopen: (messageId: string) =>
      Effect.sync(() => {
        reopened.push(messageId);
      }),
  };
  const layer = Layer.mergeAll(prisma, AiObservabilityTestLayer);

  return { messageUpserts, segmentCreates, seals, reopened, order, writer, layer };
};

const armedSegments = (boundary: Ref.Ref<Option.Option<SteerBoundarySignal>>) =>
  Stream.concat(
    Stream.fromIterable(segmentA),
    Stream.fromIterableEffect(
      Ref.set(
        boundary,
        Option.some<SteerBoundarySignal>({
          nextSegmentId: "assistant-b",
          startedAt: 1000,
          triggeredById: "member-2",
          reason: "steer",
        }),
      ).pipe(Effect.as(segmentB)),
    ),
  );

const makeSplit = (fixture: ReturnType<typeof prismaFixture>) =>
  Effect.gen(function* () {
    const boundary = yield* Ref.make(Option.none<SteerBoundarySignal>());
    const currentReplyMessageId = yield* Ref.make("assistant-a");

    return {
      boundary,
      currentReplyMessageId,
      options: {
        chatId: "conversation-1",
        modelProvider: ModelProvider.OpenAICodex,
        modelId: "gpt-5",
        boundary,
        currentReplyMessageId,
        writer: fixture.writer,
      },
    };
  });

const typesOf = (chunks: ReadonlyArray<{ readonly type: string }>) =>
  Array.map(chunks, ({ type }) => type);

interface ArmBetweenOptions {
  readonly boundary: Ref.Ref<Option.Option<SteerBoundarySignal>>;
  readonly before: ReadonlyArray<UIChunk>;
  readonly after: ReadonlyArray<UIChunk>;
  readonly reason?: SegmentBoundaryReason;
}

const armBetween = ({ boundary, before, after, reason = "steer" }: ArmBetweenOptions) =>
  Stream.concat(
    Stream.fromIterable(before),
    Stream.fromIterableEffect(
      Ref.set(
        boundary,
        Option.some<SteerBoundarySignal>({
          nextSegmentId: "assistant-b",
          startedAt: 1000,
          triggeredById: "member-2",
          reason,
        }),
      ).pipe(Effect.as(after)),
    ),
  );

const timingChunk = (timing: AgentMessageTiming) =>
  ({ type: "message-metadata", messageMetadata: { timing } }) as UIChunk;

const step = (startedAt: number, finishedAt: number) => ({ startedAt, finishedAt });

const segmentTimingsAfter = (chunks: ReadonlyArray<UIChunk>, boundaryIndex: number) =>
  Array.filterMap(chunks.slice(boundaryIndex + 1), (chunk) =>
    chunk.type === "message-metadata"
      ? Option.fromNullable(chunk.messageMetadata.timing)
      : Option.none(),
  );

interface DeferredSplitCase {
  readonly name: string;
  readonly reason: SegmentBoundaryReason;
  readonly opened: ReadonlyArray<UIChunk>;
  readonly closing: ReadonlyArray<UIChunk>;
  readonly closedBy: string;
}

const DEFERRED_SPLITS: ReadonlyArray<DeferredSplitCase> = [
  {
    name: "an open text part",
    reason: "steer",
    opened: [
      { type: "text-start", id: "t1" } as UIChunk,
      { type: "text-delta", id: "t1", delta: "still " } as UIChunk,
    ],
    closing: [
      { type: "text-delta", id: "t1", delta: "talking" } as UIChunk,
      { type: "text-end", id: "t1" } as UIChunk,
    ],
    closedBy: "text-end",
  },
  {
    name: "open reasoning",
    reason: "compaction",
    opened: [
      { type: "reasoning-start", id: "r1" } as UIChunk,
      { type: "reasoning-delta", id: "r1", delta: "still thinking" } as UIChunk,
    ],
    closing: [{ type: "reasoning-end", id: "r1" } as UIChunk],
    closedBy: "reasoning-end",
  },
  {
    name: "a tool input that is still streaming",
    reason: "steer",
    opened: [{ type: "tool-input-start", toolCallId: "call-1", toolName: "Bash" } as UIChunk],
    closing: [
      { type: "tool-input-delta", toolCallId: "call-1", inputTextDelta: "{}" } as UIChunk,
      {
        type: "tool-input-available",
        toolCallId: "call-1",
        toolName: "Bash",
        input: {},
      } as UIChunk,
      { type: "tool-output-available", toolCallId: "call-1", output: { stdout: "" } } as UIChunk,
    ],
    closedBy: "tool-output-available",
  },
  {
    name: "a tool call still waiting for its output",
    reason: "steer",
    opened: [
      {
        type: "tool-input-available",
        toolCallId: "call-2",
        toolName: "Bash",
        input: {},
      } as UIChunk,
    ],
    closing: [
      {
        type: "tool-output-available",
        toolCallId: "call-2",
        output: { stdout: "" },
        preliminary: true,
      } as UIChunk,
      { type: "finish-step" } as UIChunk,
      { type: "start-step" } as UIChunk,
      {
        type: "tool-output-available",
        toolCallId: "call-2",
        output: { stdout: "done" },
      } as UIChunk,
    ],
    closedBy: "tool-output-available",
  },
];

describe("splitSteerSegments", () => {
  it.effect("places Codex output after a steer without waiting for another model step", () => {
    const fixture = prismaFixture();

    return Effect.gen(function* () {
      const { boundary, currentReplyMessageId, options } = yield* makeSplit(fixture);
      const output = yield* splitSteerSegments(
        armBetween({
          boundary,
          before: segmentA.slice(0, -1),
          after: [
            ...textChunks("t2", "answer after the steer"),
            { type: "finish-step" } as UIChunk,
            { type: "finish" } as UIChunk,
          ],
        }),
        options,
      ).pipe(Stream.runCollect);
      const chunks = Chunk.toReadonlyArray(output);
      const boundaryIndex = typesOf(chunks).indexOf("finish");

      expect(typesOf(chunks).slice(boundaryIndex, boundaryIndex + 4)).toStrictEqual([
        "finish",
        "start",
        "start-step",
        "text-start",
      ]);
      expect(fixture.seals).toHaveLength(1);
      expect(JSON.stringify(fixture.seals[0]?.parts)).toContain("first thoughts");
      expect(JSON.stringify(fixture.seals[0]?.parts)).not.toContain("answer after the steer");
      expect(yield* Ref.get(currentReplyMessageId)).toBe("assistant-b");
    }).pipe(provideTestAiTrace(), Effect.provide(fixture.layer));
  });

  it.effect("keeps an unfinished tool and its output before a same-step Codex split", () => {
    const fixture = prismaFixture();

    return Effect.gen(function* () {
      const { boundary, options } = yield* makeSplit(fixture);
      const toolCall = {
        type: "tool-input-available",
        toolCallId: "call-1",
        toolName: "bash",
        input: { command: "echo done" },
      } as UIChunk;
      const output = yield* splitSteerSegments(
        armBetween({
          boundary,
          before: [...segmentA.slice(0, -1), toolCall],
          after: [
            ...textChunks("waiting", "The command is still running."),
            { type: "tool-output-available", toolCallId: "call-1", output: "done" } as UIChunk,
            ...textChunks("t2", "answer after the steer"),
            { type: "finish-step" } as UIChunk,
            { type: "finish" } as UIChunk,
          ],
        }),
        options,
      ).pipe(Stream.runCollect);
      const types = typesOf(Chunk.toReadonlyArray(output));

      expect(types.indexOf("tool-output-available")).toBeLessThan(types.indexOf("finish"));
      expect(types.slice(types.indexOf("finish"), types.indexOf("finish") + 4)).toStrictEqual([
        "finish",
        "start",
        "start-step",
        "text-start",
      ]);
      expect(JSON.stringify(fixture.seals[0]?.parts)).toContain("The command is still running.");
      expect(JSON.stringify(fixture.seals[0]?.parts)).not.toContain("answer after the steer");
    }).pipe(provideTestAiTrace(), Effect.provide(fixture.layer));
  });

  it.effect("leaves Claude Code on its existing step-boundary contract", () => {
    const fixture = prismaFixture();

    return Effect.gen(function* () {
      const { boundary, currentReplyMessageId, options } = yield* makeSplit(fixture);

      yield* splitSteerSegments(
        armBetween({
          boundary,
          before: segmentA.slice(0, -1),
          after: [...textChunks("t2", "same step"), { type: "finish" } as UIChunk],
        }),
        { ...options, modelProvider: ModelProvider.AnthropicClaudeCode },
      ).pipe(Stream.runDrain);

      expect(fixture.seals).toHaveLength(0);
      expect(yield* Ref.get(currentReplyMessageId)).toBe("assistant-a");
    }).pipe(provideTestAiTrace(), Effect.provide(fixture.layer));
  });

  it.effect("retains timing for two steers within the same upstream Codex step", () => {
    const fixture = prismaFixture();

    return Effect.gen(function* () {
      const { boundary, options } = yield* makeSplit(fixture);
      const second = Stream.fromIterableEffect(
        Ref.set(
          boundary,
          Option.some({
            nextSegmentId: "assistant-c",
            startedAt: 2000,
            triggeredById: "member-3",
            reason: "steer" as const,
          }),
        ).pipe(
          Effect.zipRight(TestClock.setTime(3000)),
          Effect.as([
            ...textChunks("t3", "answer after the second steer"),
            { type: "finish-step" } as UIChunk,
            { type: "finish" } as UIChunk,
          ]),
        ),
      );

      yield* splitSteerSegments(
        armBetween({
          boundary,
          before: segmentA.slice(0, -1),
          after: [
            { type: "reasoning-start", id: "r2" } as UIChunk,
            { type: "reasoning-delta", id: "r2", delta: "thinking after the steer" } as UIChunk,
            { type: "reasoning-end", id: "r2" } as UIChunk,
          ],
        }).pipe(Stream.concat(second)),
        options,
      ).pipe(Stream.runDrain);

      expect(fixture.seals.map(({ id }) => id)).toStrictEqual(["assistant-a", "assistant-b"]);
      expect(fixture.seals[1]?.metadata?.timing).toMatchObject({
        startedAt: 1000,
        steps: [{ startedAt: 1000, finishedAt: expect.any(Number) }],
      });
      expect(fixture.seals[1]?.metadata?.timing?.steps[0]?.finishedAt).toBeGreaterThan(1000);
    }).pipe(provideTestAiTrace(), Effect.provide(fixture.layer));
  });

  it.effect("seals the segment and opens the next one at the armed step boundary", () => {
    const fixture = prismaFixture();

    return Effect.gen(function* () {
      const { boundary, currentReplyMessageId, options } = yield* makeSplit(fixture);

      const output = yield* splitSteerSegments(armedSegments(boundary), options).pipe(
        Stream.runCollect,
      );

      const chunks = Chunk.toReadonlyArray(output) as UIChunk[];
      const types = typesOf(chunks);
      const boundaryIndex = types.indexOf("finish");

      expect(boundaryIndex).toBeGreaterThan(0);
      expect(types[boundaryIndex + 1]).toBe("start");
      expect(types[boundaryIndex + 2]).toBe("start-step");
      expect((chunks[boundaryIndex + 1] as { messageId?: string }).messageId).toBe("assistant-b");
      expect(yield* Ref.get(currentReplyMessageId)).toBe("assistant-b");

      expect(fixture.seals).toHaveLength(1);
      expect(fixture.seals[0]?.id).toBe("assistant-a");
      expect(JSON.stringify(fixture.seals[0]?.parts)).toContain("first thoughts");
      expect(fixture.order).toStrictEqual(["seal", "placeholder"]);

      const placeholderB = fixture.messageUpserts[0] as {
        create: { id: string; message: AgentUIMessage; schemaVersion: number };
      };

      expect(fixture.messageUpserts).toHaveLength(1);
      expect(placeholderB.create).toMatchObject({
        id: "assistant-b",
        message: { id: "assistant-b", parts: [] },
        schemaVersion: 2,
      });
      expect(fixture.segmentCreates).toStrictEqual([
        expect.objectContaining({ skipDuplicates: true }),
      ]);

      const posthog = yield* PosthogTest;
      const spans = (yield* posthog.getCapturedEvents).filter(
        ({ event, properties }) =>
          event === "$ai_span" && properties?.$ai_span_name === "steer_segment",
      );

      expect(spans).toHaveLength(1);
      expect(JSON.stringify(spans[0]?.properties)).toContain('"next_message_id":"assistant-b"');
    }).pipe(provideTestAiTrace(), Effect.provide(fixture.layer));
  });

  it.effect("stamps a cursor before every start-step and restarts them at the next segment", () => {
    const fixture = prismaFixture();

    return Effect.gen(function* () {
      const { boundary, options } = yield* makeSplit(fixture);

      const output = yield* stampStreamCursors({
        stream: splitSteerSegments(armedSegments(boundary), options),
      }).pipe(Stream.runCollect);

      const chunks = Chunk.toReadonlyArray(output);
      const cursors = Array.filterMap(chunks, (chunk) =>
        chunk.type === "data-streamCursor" ? Option.some(chunk.data) : Option.none(),
      );
      const types = typesOf(chunks);

      expect(
        types.every(
          (type, index) => type !== "start-step" || types[index - 1] === "data-streamCursor",
        ),
      ).toBe(true);
      expect(cursors).toStrictEqual([
        { messageId: "assistant-a", step: 0, partIndex: 0 },
        { messageId: "assistant-a", step: 0, partIndex: 0 },
        { messageId: "assistant-b", step: 0, partIndex: 0 },
        { messageId: "assistant-b", step: 0, partIndex: 0 },
      ]);
    }).pipe(provideTestAiTrace(), Effect.provide(fixture.layer));
  });

  it.effect("splits on a compaction boundary and names its span for the compaction", () => {
    const fixture = prismaFixture();

    return Effect.gen(function* () {
      const { boundary, options } = yield* makeSplit(fixture);

      const armAndContinue = Stream.fromIterableEffect(
        Ref.set(
          boundary,
          Option.some<SteerBoundarySignal>({
            nextSegmentId: "assistant-b",
            startedAt: 1000,
            triggeredById: "member-1",
            reason: "compaction",
          }),
        ).pipe(Effect.as(segmentB)),
      );

      const output = yield* splitSteerSegments(
        Stream.concat(Stream.fromIterable(segmentA), armAndContinue),
        options,
      ).pipe(Stream.runCollect);

      const types = typesOf(Chunk.toReadonlyArray(output));
      const boundaryIndex = types.indexOf("finish");

      expect(boundaryIndex).toBeGreaterThan(0);
      expect(types[boundaryIndex + 1]).toBe("start");
      expect(fixture.seals).toHaveLength(1);
      expect(fixture.messageUpserts).toHaveLength(1);

      const posthog = yield* PosthogTest;
      const spanNames = (yield* posthog.getCapturedEvents)
        .filter(({ event }) => event === "$ai_span")
        .map(({ properties }) => properties?.$ai_span_name);

      expect(spanNames).toContain("compaction_segment");
      expect(spanNames).not.toContain("steer_segment");
    }).pipe(provideTestAiTrace(), Effect.provide(fixture.layer));
  });

  it.effect("passes chunks through untouched when no boundary is armed", () => {
    const fixture = prismaFixture();

    return Effect.gen(function* () {
      const { currentReplyMessageId, options } = yield* makeSplit(fixture);

      const output = yield* splitSteerSegments(
        Stream.fromIterable([...segmentA, ...segmentB]),
        options,
      ).pipe(Stream.runCollect);

      expect(Chunk.toReadonlyArray(output)).toHaveLength(segmentA.length + segmentB.length);
      expect(fixture.seals).toHaveLength(0);
      expect(fixture.messageUpserts).toHaveLength(0);
      expect(yield* Ref.get(currentReplyMessageId)).toBe("assistant-a");
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("keeps the reply on the previous segment when that segment cannot be sealed", () => {
    const fixture = prismaFixture({ sealFails: true });

    return Effect.gen(function* () {
      const { boundary, currentReplyMessageId, options } = yield* makeSplit(fixture);

      const output = yield* splitSteerSegments(armedSegments(boundary), options).pipe(
        Stream.runCollect,
      );

      expect(Chunk.toReadonlyArray(output)).toHaveLength(segmentA.length + segmentB.length);
      expect(fixture.messageUpserts).toHaveLength(0);
      expect(fixture.reopened).toStrictEqual(["assistant-a"]);
      expect(yield* Ref.get(currentReplyMessageId)).toBe("assistant-a");
    }).pipe(Effect.provide(fixture.layer));
  });

  it.live("opens the next segment after a dropped connection once the segment is sealed", () => {
    const fixture = prismaFixture({ droppedPlaceholderWrites: 1 });

    return Effect.gen(function* () {
      const { boundary, currentReplyMessageId, options } = yield* makeSplit(fixture);

      yield* splitSteerSegments(armedSegments(boundary), options).pipe(Stream.runDrain);

      expect(fixture.seals).toHaveLength(1);
      expect(fixture.messageUpserts).toHaveLength(1);
      expect(fixture.reopened).toStrictEqual([]);
      expect(yield* Ref.get(currentReplyMessageId)).toBe("assistant-b");
    }).pipe(provideTestAiTrace(), Effect.provide(fixture.layer));
  });

  it.live("reopens the sealed segment when its next placeholder cannot be opened", () => {
    const fixture = prismaFixture({ droppedPlaceholderWrites: 10 });

    return Effect.gen(function* () {
      const { boundary, currentReplyMessageId, options } = yield* makeSplit(fixture);

      const output = yield* splitSteerSegments(armedSegments(boundary), options).pipe(
        Stream.runCollect,
      );

      expect(fixture.seals).toHaveLength(1);
      expect(fixture.messageUpserts).toHaveLength(0);
      expect(fixture.reopened).toStrictEqual(["assistant-a"]);
      expect(typesOf(Chunk.toReadonlyArray(output))).toStrictEqual(
        typesOf([...segmentA, ...segmentB]),
      );
      expect(yield* Ref.get(currentReplyMessageId)).toBe("assistant-a");
    }).pipe(provideTestAiTrace(), Effect.provide(fixture.layer));
  });
});

describe("splitSteerSegments at a clean boundary", () => {
  it.effect("starts same-step Codex timing at the steer rather than the original reply", () => {
    const fixture = prismaFixture();

    return Effect.gen(function* () {
      const { boundary, options } = yield* makeSplit(fixture);
      const segmentStepOffset = yield* Ref.make(0);
      const segmentPartStartedAt = yield* Ref.make<number | undefined>(undefined);

      const output = yield* splitSteerSegments(
        armBetween({
          boundary,
          before: [
            ...segmentA.slice(0, -1),
            timingChunk({ startedAt: 100, steps: [step(100, 200)] }),
          ],
          after: [
            ...textChunks("t2", "answer after the steer"),
            timingChunk({
              startedAt: 100,
              steps: [step(100, 1200)],
              tools: { before: step(150, 180), after: step(1050, 1100) },
            }),
            { type: "finish-step" } as UIChunk,
            { type: "finish" } as UIChunk,
          ],
        }),
        { ...options, segmentStepOffset, segmentPartStartedAt },
      ).pipe(Stream.runCollect);
      const chunks = Chunk.toReadonlyArray(output);

      expect(segmentTimingsAfter(chunks, typesOf(chunks).indexOf("finish"))).toStrictEqual([
        { startedAt: 1000, steps: [step(1000, 1200)], tools: { after: step(1050, 1100) } },
      ]);
      expect(yield* Ref.get(segmentStepOffset)).toBe(0);
      expect(yield* Ref.get(segmentPartStartedAt)).toBe(1000);
    }).pipe(provideTestAiTrace(), Effect.provide(fixture.layer));
  });

  Array.forEach(DEFERRED_SPLITS, ({ name, reason, opened, closing, closedBy }) =>
    it.effect(
      `holds a ${reason} split while ${name} is open and splits at the next clean step`,
      () => {
        const fixture = prismaFixture();

        return Effect.gen(function* () {
          const { boundary, currentReplyMessageId, options } = yield* makeSplit(fixture);

          const output = yield* splitSteerSegments(
            armBetween({
              boundary,
              reason,
              before: [
                { type: "start", messageId: "assistant-a" } as UIChunk,
                { type: "start-step" } as UIChunk,
                ...opened,
              ],
              after: [
                { type: "finish-step" } as UIChunk,
                { type: "start-step" } as UIChunk,
                ...closing,
                { type: "finish-step" } as UIChunk,
                ...segmentB,
              ],
            }),
            options,
          ).pipe(Stream.runCollect);

          const types = typesOf(Chunk.toReadonlyArray(output));
          const boundaryIndex = types.indexOf("finish");
          const held = types.slice(0, boundaryIndex);

          expect(types.slice(boundaryIndex, boundaryIndex + 3)).toStrictEqual([
            "finish",
            "start",
            "start-step",
          ]);
          expect(held.filter((type) => type === "start-step")).toHaveLength(
            2 + typesOf(closing).filter((type) => type === "start-step").length,
          );
          expect(held.lastIndexOf(closedBy)).toBeGreaterThan(held.lastIndexOf("start-step"));
          expect(fixture.seals).toHaveLength(1);
          expect(yield* Ref.get(currentReplyMessageId)).toBe("assistant-b");
          expect(Option.isNone(yield* Ref.get(boundary))).toBe(true);
        }).pipe(provideTestAiTrace(), Effect.provide(fixture.layer));
      },
    ),
  );

  it.effect("measures the next segment from its own first step", () => {
    const fixture = prismaFixture();

    return Effect.gen(function* () {
      const { boundary, options } = yield* makeSplit(fixture);
      const segmentStepOffset = yield* Ref.make(0);

      const output = yield* splitSteerSegments(
        armBetween({
          boundary,
          before: [
            {
              type: "start",
              messageId: "assistant-a",
              messageMetadata: { timing: { startedAt: 100, steps: [] } },
            } as UIChunk,
            { type: "start-step" } as UIChunk,
            timingChunk({ startedAt: 100, steps: [step(100, 100)] }),
            ...textChunks("t1", "first thoughts"),
            { type: "finish-step" } as UIChunk,
            timingChunk({
              startedAt: 100,
              steps: [step(100, 200)],
              tools: { "call-a": step(150, 180) },
            }),
          ],
          after: [
            { type: "start-step" } as UIChunk,
            timingChunk({ startedAt: 100, steps: [step(100, 200), step(300, 300)] }),
            ...textChunks("t2", "answer after the steer"),
            { type: "finish-step" } as UIChunk,
            timingChunk({
              startedAt: 100,
              steps: [step(100, 200), step(300, 400)],
              tools: { "call-a": step(150, 180), "call-b": step(320, 350) },
            }),
            { type: "finish" } as UIChunk,
          ],
        }),
        { ...options, segmentStepOffset },
      ).pipe(Stream.runCollect);

      const chunks = Chunk.toReadonlyArray(output);

      expect(segmentTimingsAfter(chunks, typesOf(chunks).indexOf("finish"))).toStrictEqual([
        { startedAt: 300, steps: [step(300, 300)] },
        { startedAt: 300, steps: [step(300, 400)], tools: { "call-b": step(320, 350) } },
      ]);
      expect(fixture.seals[0]?.metadata?.timing?.steps).toStrictEqual([step(100, 200)]);
      expect(yield* Ref.get(segmentStepOffset)).toBe(1);
    }).pipe(provideTestAiTrace(), Effect.provide(fixture.layer));
  });

  it.effect("leaves timing alone when the stream already restarted it at the split", () => {
    const fixture = prismaFixture();

    return Effect.gen(function* () {
      const { boundary, options } = yield* makeSplit(fixture);
      const segmentStepOffset = yield* Ref.make(0);

      const output = yield* splitSteerSegments(
        armBetween({
          boundary,
          before: [
            ...segmentA.slice(0, 2),
            timingChunk({ startedAt: 100, steps: [step(100, 100)] }),
            ...segmentA.slice(2),
          ],
          after: [
            { type: "start-step" } as UIChunk,
            timingChunk({ startedAt: 300, steps: [step(300, 300)] }),
            ...textChunks("t2", "answer after the steer"),
            { type: "finish-step" } as UIChunk,
            timingChunk({ startedAt: 300, steps: [step(300, 400)] }),
          ],
        }),
        { ...options, segmentStepOffset },
      ).pipe(Stream.runCollect);

      const chunks = Chunk.toReadonlyArray(output);

      expect(segmentTimingsAfter(chunks, typesOf(chunks).indexOf("finish"))).toStrictEqual([
        { startedAt: 300, steps: [step(300, 300)] },
        { startedAt: 300, steps: [step(300, 400)] },
      ]);
      expect(yield* Ref.get(segmentStepOffset)).toBe(0);
    }).pipe(provideTestAiTrace(), Effect.provide(fixture.layer));
  });
});

describe("armSegmentBoundary", () => {
  it.effect("gives a compaction and a steer in one step the same boundary", () =>
    Effect.gen(function* () {
      const boundary = yield* Ref.make(Option.none<SteerBoundarySignal>());

      const compactionSegmentId = yield* armSegmentBoundary({
        boundary,
        reason: "compaction",
        triggeredById: "member-1",
      });
      const steerSegmentId = yield* armSegmentBoundary({
        boundary,
        reason: "steer",
        triggeredById: "member-2",
      });

      const armed = yield* Ref.get(boundary);

      expect(steerSegmentId).toBe(compactionSegmentId);
      expect(Option.getOrThrow(armed).reason).toBe("compaction");
    }),
  );

  it.effect("clears the boundary when it is disarmed", () =>
    Effect.gen(function* () {
      const boundary = yield* Ref.make(Option.none<SteerBoundarySignal>());

      yield* armSegmentBoundary({ boundary, reason: "compaction", triggeredById: "member-1" });
      yield* disarmSegmentBoundary({ boundary });

      expect(Option.isNone(yield* Ref.get(boundary))).toBe(true);
    }),
  );

  it.effect("keeps a held boundary armed so disarming it cancels the split", () => {
    const fixture = prismaFixture();

    return Effect.gen(function* () {
      const { boundary, currentReplyMessageId, options } = yield* makeSplit(fixture);

      const held = armBetween({
        boundary,
        before: [
          { type: "start", messageId: "assistant-a" } as UIChunk,
          { type: "start-step" } as UIChunk,
          { type: "text-start", id: "t1" } as UIChunk,
        ],
        after: [{ type: "finish-step" } as UIChunk, { type: "start-step" } as UIChunk],
      });
      const disarmed = Stream.fromIterableEffect(
        disarmSegmentBoundary({ boundary }).pipe(
          Effect.as([
            { type: "text-end", id: "t1" } as UIChunk,
            { type: "finish-step" } as UIChunk,
            ...segmentB,
          ]),
        ),
      );

      const output = yield* splitSteerSegments(Stream.concat(held, disarmed), options).pipe(
        Stream.runCollect,
      );

      expect(
        typesOf(Chunk.toReadonlyArray(output)).filter((type) => type === "start"),
      ).toHaveLength(1);
      expect(fixture.seals).toHaveLength(0);
      expect(yield* Ref.get(currentReplyMessageId)).toBe("assistant-a");
    }).pipe(Effect.provide(fixture.layer));
  });
});
