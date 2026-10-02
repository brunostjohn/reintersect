import type { InferUIMessageChunk } from "ai";
import type { AgentUIMessage } from "#exports/ai/index";
import { describe, expect, it } from "@effect/vitest";
import { ModelProvider, PrismaConnectionError, PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import {
  AiObservabilityTestLayer,
  PosthogTest,
  provideTestAiTrace,
} from "@reintersect/effect/test";
import { Array, Chunk, Effect, Layer, Option, Ref, Stream } from "effect";
import { stampStreamCursors, TranscriptSealFailure } from "#ai/transcript/index";
import {
  armSegmentBoundary,
  disarmSegmentBoundary,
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

describe("splitSteerSegments", () => {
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

describe("armSegmentBoundary", () => {
  it.effect("gives a compaction and a steer in one step the same boundary", () =>
    Effect.gen(function* () {
      const boundary = yield* Ref.make(Option.none<SteerBoundarySignal>());
      const segmentReset = yield* Ref.make(false);

      const compactionSegmentId = yield* armSegmentBoundary({
        boundary,
        segmentReset,
        reason: "compaction",
        triggeredById: "member-1",
      });
      const steerSegmentId = yield* armSegmentBoundary({
        boundary,
        segmentReset,
        reason: "steer",
        triggeredById: "member-2",
      });

      const armed = yield* Ref.get(boundary);

      expect(steerSegmentId).toBe(compactionSegmentId);
      expect(Option.getOrThrow(armed).reason).toBe("compaction");
      expect(yield* Ref.get(segmentReset)).toBe(true);
    }),
  );

  it.effect("clears the boundary and the segment reset when it is disarmed", () =>
    Effect.gen(function* () {
      const boundary = yield* Ref.make(Option.none<SteerBoundarySignal>());
      const segmentReset = yield* Ref.make(false);

      yield* armSegmentBoundary({
        boundary,
        segmentReset,
        reason: "compaction",
        triggeredById: "member-1",
      });
      yield* disarmSegmentBoundary({ boundary, segmentReset });

      expect(Option.isNone(yield* Ref.get(boundary))).toBe(true);
      expect(yield* Ref.get(segmentReset)).toBe(false);
    }),
  );
});
