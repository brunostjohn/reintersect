import type { ModelProvider } from "@reintersect/database";
import type { ReasoningEffort } from "@reintersect/effect/schema";
import type { InferUIMessageChunk } from "ai";
import type { TranscriptWriter } from "#ai/transcript/index";
import type { AgentUIMessage } from "#exports/ai/index";
import { createId } from "@paralleldrive/cuid2";
import { AiObservability } from "@reintersect/effect/services";
import { readUIMessageStream } from "ai";
import { Clock, Effect, Option, Ref, Stream } from "effect";
import { persistAssistantSegment } from "./persistAssistantResponse";

type Chunk = InferUIMessageChunk<AgentUIMessage>;

export type SegmentBoundaryReason = "steer" | "compaction";

const SEGMENT_SPAN_NAMES = {
  steer: "steer_segment",
  compaction: "compaction_segment",
} as const satisfies Record<SegmentBoundaryReason, string>;

export interface SteerBoundarySignal {
  readonly nextSegmentId: string;
  readonly startedAt: number;
  readonly triggeredById: string;
  readonly reason: SegmentBoundaryReason;
}

export interface SegmentBoundaryRefs {
  readonly boundary: Ref.Ref<Option.Option<SteerBoundarySignal>>;
  readonly segmentReset: Ref.Ref<boolean>;
}

export interface ArmSegmentBoundaryOptions extends SegmentBoundaryRefs {
  readonly reason: SegmentBoundaryReason;
  readonly triggeredById: string;
}

export const armSegmentBoundary = Effect.fnUntraced(function* (options: ArmSegmentBoundaryOptions) {
  const armed = yield* Ref.get(options.boundary);

  if (Option.isSome(armed)) return armed.value.nextSegmentId;

  const startedAt = yield* Clock.currentTimeMillis;
  const signal: SteerBoundarySignal = {
    nextSegmentId: createId(),
    startedAt,
    triggeredById: options.triggeredById,
    reason: options.reason,
  };

  yield* Ref.set(options.boundary, Option.some(signal));
  yield* Ref.set(options.segmentReset, true);

  return signal.nextSegmentId;
});

export const disarmSegmentBoundary = Effect.fnUntraced(function* (options: SegmentBoundaryRefs) {
  yield* Ref.set(options.boundary, Option.none<SteerBoundarySignal>());
  yield* Ref.set(options.segmentReset, false);
});

export interface SplitSteerSegmentsOptions {
  readonly chatId: string;
  readonly modelProvider: ModelProvider;
  readonly modelId: string;
  readonly reasoningEffort?: ReasoningEffort;
  readonly boundary: Ref.Ref<Option.Option<SteerBoundarySignal>>;
  readonly currentReplyMessageId: Ref.Ref<string>;
  readonly seedMessage?: AgentUIMessage;
  readonly writer: TranscriptWriter;
}

interface SplitterState {
  readonly buffer: ReadonlyArray<Chunk>;
  readonly seed: AgentUIMessage | undefined;
  readonly pending: Option.Option<SteerBoundarySignal>;
}

const chunkReadable = (chunks: ReadonlyArray<Chunk>) =>
  new ReadableStream<Chunk>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });

const foldSegment = (chunks: ReadonlyArray<Chunk>, seed: AgentUIMessage | undefined) =>
  Stream.fromAsyncIterable(
    readUIMessageStream<AgentUIMessage>({
      stream: chunkReadable(chunks),
      message: seed === undefined ? undefined : structuredClone(seed),
    }),
    (error) => error,
  ).pipe(Stream.runLast);

type SplitterOutput = readonly [SplitterState, ReadonlyArray<Chunk>];

export const splitSteerSegments = <E, R>(
  stream: Stream.Stream<Chunk, E, R>,
  options: SplitSteerSegmentsOptions,
) =>
  stream.pipe(
    Stream.mapAccumEffect(
      {
        buffer: [],
        seed: options.seedMessage,
        pending: Option.none(),
      } as SplitterState,
      (state, chunk) =>
        Effect.gen(function* () {
          const observability = yield* AiObservability;

          const armed = yield* Ref.getAndSet(options.boundary, Option.none<SteerBoundarySignal>());
          const pending = Option.isSome(armed) ? armed : state.pending;
          const grownBuffer: ReadonlyArray<Chunk> = [...state.buffer, chunk];
          const passthrough: SplitterOutput = [{ ...state, pending, buffer: grownBuffer }, [chunk]];

          if (Option.isNone(pending) || chunk.type !== "start-step") return passthrough;

          const boundaryNow = yield* Clock.currentTimeMillis;
          const folded = yield* foldSegment(state.buffer, state.seed);

          if (Option.isNone(folded)) return passthrough;

          const settled = yield* persistAssistantSegment({
            chatId: options.chatId,
            segmentMessage: folded.value,
            boundaryNow,
            nextSegment: {
              id: pending.value.nextSegmentId,
              startedAt: pending.value.startedAt,
              triggeredById: pending.value.triggeredById,
            },
            modelProvider: options.modelProvider,
            modelId: options.modelId,
            reasoningEffort: options.reasoningEffort,
            writer: options.writer,
          });
          yield* Ref.set(options.currentReplyMessageId, pending.value.nextSegmentId);

          yield* observability.captureSpan({
            name: SEGMENT_SPAN_NAMES[pending.value.reason],
            input: {
              conversation_id: options.chatId,
              previous_message_id: folded.value.id,
              next_message_id: pending.value.nextSegmentId,
              triggered_by_member_id: pending.value.triggeredById,
            },
            latencyMs: boundaryNow - pending.value.startedAt,
            startedAt: pending.value.startedAt,
            properties: { feature: "agent", conversation_id: options.chatId },
          });

          const finishChunk = {
            type: "finish",
            messageMetadata: settled.metadata,
          } as Chunk;
          const startChunk = {
            type: "start",
            messageId: pending.value.nextSegmentId,
            messageMetadata: {
              timing: { startedAt: pending.value.startedAt, steps: [] },
            },
          } as Chunk;

          const splitOutput: SplitterOutput = [
            {
              buffer: [startChunk, chunk],
              seed: undefined,
              pending: Option.none<SteerBoundarySignal>(),
            },
            [finishChunk, startChunk, chunk],
          ];

          return splitOutput;
        }).pipe(
          Effect.catchAllCause(
            (cause): Effect.Effect<SplitterOutput> =>
              Effect.logWarning("Assistant segment split failed, continuing without a split", {
                cause,
                chatId: options.chatId,
              }).pipe(
                Effect.zipRight(
                  Effect.flatMap(Ref.get(options.currentReplyMessageId), options.writer.reopen),
                ),
                Effect.as<SplitterOutput>([
                  {
                    ...state,
                    pending: Option.none<SteerBoundarySignal>(),
                    buffer: [...state.buffer, chunk],
                  },
                  [chunk],
                ]),
              ),
          ),
        ),
    ),
    Stream.flattenIterables,
  );
