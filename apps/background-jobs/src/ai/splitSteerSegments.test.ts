import type { InferUIMessageChunk } from "ai";
import type { AgentUIMessage } from "#exports/ai/index";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  AiObservabilityTestLayer,
  PosthogTest,
  provideTestAiTrace,
} from "@reintersect/effect/test";
import { Chunk, Effect, Layer, Option, Ref, Schema, Stream } from "effect";
import {
  armSegmentBoundary,
  disarmSegmentBoundary,
  type SteerBoundarySignal,
  splitSteerSegments,
} from "./splitSteerSegments";

type UIChunk = InferUIMessageChunk<AgentUIMessage>;

class DatabaseUnavailableError extends Schema.TaggedError<DatabaseUnavailableError>()(
  "DatabaseUnavailableError",
  { message: Schema.String },
) {}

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

const prismaFixture = (options: { readonly persistenceFails?: boolean } = {}) => {
  const messageUpserts: Array<Record<string, unknown>> = [];
  const eventUpserts: Array<Record<string, unknown>> = [];
  const prisma = Layer.succeed(PrismaService, {
    $executeRaw: () => Effect.succeed(1),
    $transaction: (effect: Effect.Effect<unknown>) => effect,
    memberAgentConversationAssistantMessage: {
      upsert: (args: Record<string, unknown>) => {
        if (options.persistenceFails) {
          return Effect.fail(new DatabaseUnavailableError({ message: "database unavailable" }));
        }

        messageUpserts.push(args);

        return Effect.succeed({});
      },
    },
    memberAgentConversationEvent: {
      findFirst: () => Effect.succeed({ sortPath: "01AAAAAAAAAAAAAAAAAAAAAAAA" }),
      upsert: (args: Record<string, unknown>) => {
        eventUpserts.push(args);

        return Effect.succeed({});
      },
    },
    memberAgentConversation: {
      update: () => Effect.succeed({}),
    },
  } as unknown as PrismaService);
  const layer = Layer.mergeAll(prisma, AiObservabilityTestLayer);

  return { messageUpserts, eventUpserts, layer };
};

describe("splitSteerSegments", () => {
  it.effect("splices a finish and a fresh start at the armed step boundary", () => {
    const fixture = prismaFixture();

    return Effect.gen(function* () {
      const boundary = yield* Ref.make(Option.none<SteerBoundarySignal>());
      const currentReplyMessageId = yield* Ref.make("assistant-a");

      const armAndContinue = Stream.fromIterableEffect(
        Ref.set(
          boundary,
          Option.some<SteerBoundarySignal>({
            nextSegmentId: "assistant-b",
            startedAt: 1000,
            triggeredById: "member-2",
            reason: "steer",
          }),
        ).pipe(Effect.as(segmentB)),
      );

      const output = yield* splitSteerSegments(
        Stream.concat(Stream.fromIterable(segmentA), armAndContinue),
        {
          chatId: "conversation-1",
          memberId: "member-1",
          modelProvider: "OpenAICodex",
          modelId: "gpt-5",
          boundary,
          currentReplyMessageId,
        },
      ).pipe(Stream.runCollect);

      const chunks = Chunk.toReadonlyArray(output) as UIChunk[];
      const types = chunks.map(({ type }) => type);
      const boundaryIndex = types.indexOf("finish");

      expect(boundaryIndex).toBeGreaterThan(0);
      expect(types[boundaryIndex + 1]).toBe("start");
      expect(types[boundaryIndex + 2]).toBe("start-step");
      expect((chunks[boundaryIndex + 1] as { messageId?: string }).messageId).toBe("assistant-b");
      expect(yield* Ref.get(currentReplyMessageId)).toBe("assistant-b");

      const persistedA = fixture.messageUpserts[0] as {
        create: { id: string; message: AgentUIMessage };
      };
      expect(persistedA.create.id).toBe("assistant-a");
      expect(JSON.stringify(persistedA.create.message.parts)).toContain("first thoughts");

      const placeholderB = fixture.messageUpserts[1] as { create: { id: string } };
      expect(placeholderB.create.id).toBe("assistant-b");

      const posthog = yield* PosthogTest;
      const spans = (yield* posthog.getCapturedEvents).filter(
        ({ event, properties }) =>
          event === "$ai_span" && properties?.$ai_span_name === "steer_segment",
      );

      expect(spans).toHaveLength(1);
      expect(JSON.stringify(spans[0]?.properties)).toContain('"next_message_id":"assistant-b"');
    }).pipe(provideTestAiTrace(), Effect.provide(fixture.layer));
  });

  it.effect("splits on a compaction boundary and names its span for the compaction", () => {
    const fixture = prismaFixture();

    return Effect.gen(function* () {
      const boundary = yield* Ref.make(Option.none<SteerBoundarySignal>());
      const currentReplyMessageId = yield* Ref.make("assistant-a");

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
        {
          chatId: "conversation-1",
          memberId: "member-1",
          modelProvider: "OpenAICodex",
          modelId: "gpt-5",
          boundary,
          currentReplyMessageId,
        },
      ).pipe(Stream.runCollect);

      const types = (Chunk.toReadonlyArray(output) as UIChunk[]).map(({ type }) => type);
      const boundaryIndex = types.indexOf("finish");

      expect(boundaryIndex).toBeGreaterThan(0);
      expect(types[boundaryIndex + 1]).toBe("start");
      expect(fixture.messageUpserts).toHaveLength(2);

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
      const boundary = yield* Ref.make(Option.none<SteerBoundarySignal>());
      const currentReplyMessageId = yield* Ref.make("assistant-a");

      const output = yield* splitSteerSegments(Stream.fromIterable([...segmentA, ...segmentB]), {
        chatId: "conversation-1",
        memberId: "member-1",
        modelProvider: "OpenAICodex",
        modelId: "gpt-5",
        boundary,
        currentReplyMessageId,
      }).pipe(Stream.runCollect);

      expect(Chunk.toReadonlyArray(output)).toHaveLength(segmentA.length + segmentB.length);
      expect(fixture.messageUpserts).toHaveLength(0);
      expect(yield* Ref.get(currentReplyMessageId)).toBe("assistant-a");
    }).pipe(Effect.provide(fixture.layer));
  });

  it.effect("keeps the reply id on the previous segment when the split cannot be persisted", () => {
    const fixture = prismaFixture({ persistenceFails: true });

    return Effect.gen(function* () {
      const boundary = yield* Ref.make(Option.none<SteerBoundarySignal>());
      const currentReplyMessageId = yield* Ref.make("assistant-a");

      const armAndContinue = Stream.fromIterableEffect(
        Ref.set(
          boundary,
          Option.some<SteerBoundarySignal>({
            nextSegmentId: "assistant-b",
            startedAt: 1000,
            triggeredById: "member-2",
            reason: "steer",
          }),
        ).pipe(Effect.as(segmentB)),
      );

      const output = yield* splitSteerSegments(
        Stream.concat(Stream.fromIterable(segmentA), armAndContinue),
        {
          chatId: "conversation-1",
          memberId: "member-1",
          modelProvider: "OpenAICodex",
          modelId: "gpt-5",
          boundary,
          currentReplyMessageId,
        },
      ).pipe(Stream.runCollect);

      expect(Chunk.toReadonlyArray(output)).toHaveLength(segmentA.length + segmentB.length);
      expect(yield* Ref.get(currentReplyMessageId)).toBe("assistant-a");
    }).pipe(Effect.provide(fixture.layer));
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
