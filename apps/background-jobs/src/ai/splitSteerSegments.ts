import type { ModelProvider } from "@reintersect/database";
import type { ReasoningEffort } from "@reintersect/effect/schema";
import type { InferUIMessageChunk } from "ai";
import type { TranscriptWriter } from "#ai/transcript/index";
import type { AgentMessageTiming, AgentUIMessage, Metadata } from "#exports/ai/index";
import { createId } from "@paralleldrive/cuid2";
import { AiObservability } from "@reintersect/effect/services";
import { readUIMessageStream } from "ai";
import { Array, Clock, Effect, HashMap, HashSet, Match, Option, Record, Ref, Stream } from "effect";
import { persistAssistantSegment } from "./persistAssistantResponse";

type Chunk = InferUIMessageChunk<AgentUIMessage>;

export type SegmentBoundaryReason = "steer" | "compaction";

const SEGMENT_SPAN_NAMES = {
  steer: "steer_segment",
  compaction: "compaction_segment",
} as const satisfies { readonly [Reason in SegmentBoundaryReason]: string };

export interface SteerBoundarySignal {
  readonly nextSegmentId: string;
  readonly startedAt: number;
  readonly triggeredById: string;
  readonly reason: SegmentBoundaryReason;
}

export interface SegmentBoundaryRefs {
  readonly boundary: Ref.Ref<Option.Option<SteerBoundarySignal>>;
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

  return signal.nextSegmentId;
});

export const disarmSegmentBoundary = ({ boundary }: SegmentBoundaryRefs) =>
  Ref.set(boundary, Option.none<SteerBoundarySignal>());

export interface SplitSteerSegmentsOptions {
  readonly chatId: string;
  readonly modelProvider: ModelProvider;
  readonly modelId: string;
  readonly reasoningEffort?: ReasoningEffort;
  readonly boundary: Ref.Ref<Option.Option<SteerBoundarySignal>>;
  readonly currentReplyMessageId: Ref.Ref<string>;
  readonly seedMessage?: AgentUIMessage;
  readonly writer: TranscriptWriter;
  readonly segmentStepOffset?: Ref.Ref<number>;
}

interface OpenParts {
  readonly text: HashSet.HashSet<string>;
  readonly reasoning: HashSet.HashSet<string>;
  readonly toolInputs: HashSet.HashSet<string>;
  readonly toolOutputs: HashMap.HashMap<string, number>;
  readonly step: number;
}

const NOTHING_OPEN: OpenParts = {
  text: HashSet.empty(),
  reasoning: HashSet.empty(),
  toolInputs: HashSet.empty(),
  toolOutputs: HashMap.empty(),
  step: 0,
};

const awaitToolOutput = (toolCallId: string) => (open: OpenParts) => ({
  ...open,
  toolInputs: HashSet.remove(open.toolInputs, toolCallId),
  toolOutputs: HashMap.set(open.toolOutputs, toolCallId, open.step),
});

const settleTool = (toolCallId: string) => (open: OpenParts) => ({
  ...open,
  toolInputs: HashSet.remove(open.toolInputs, toolCallId),
  toolOutputs: HashMap.remove(open.toolOutputs, toolCallId),
});

const openPartsTransition = Match.type<Chunk>().pipe(
  Match.when({ type: "text-start" }, ({ id }) => (open: OpenParts) => ({
    ...open,
    text: HashSet.add(open.text, id),
  })),
  Match.when({ type: "text-end" }, ({ id }) => (open: OpenParts) => ({
    ...open,
    text: HashSet.remove(open.text, id),
  })),
  Match.when({ type: "reasoning-start" }, ({ id }) => (open: OpenParts) => ({
    ...open,
    reasoning: HashSet.add(open.reasoning, id),
  })),
  Match.when({ type: "reasoning-end" }, ({ id }) => (open: OpenParts) => ({
    ...open,
    reasoning: HashSet.remove(open.reasoning, id),
  })),
  Match.when({ type: "tool-input-start" }, ({ toolCallId }) => (open: OpenParts) => ({
    ...open,
    toolInputs: HashSet.add(open.toolInputs, toolCallId),
  })),
  Match.when({ type: "tool-input-available" }, ({ toolCallId }) => awaitToolOutput(toolCallId)),
  Match.when({ type: "tool-output-available", preliminary: true }, () => (open: OpenParts) => open),
  Match.when(
    {
      type: Match.is(
        "tool-input-error",
        "tool-output-available",
        "tool-output-error",
        "tool-output-denied",
      ),
    },
    ({ toolCallId }) => settleTool(toolCallId),
  ),
  Match.when({ type: "start-step" }, () => (open: OpenParts) => ({ ...open, step: open.step + 1 })),
  Match.when({ type: "reset-step" }, () => (open: OpenParts) => ({
    ...NOTHING_OPEN,
    toolOutputs: HashMap.filter(open.toolOutputs, (step) => step < open.step),
    step: open.step,
  })),
  Match.orElse(() => (open: OpenParts) => open),
);

const trackOpenParts = (open: OpenParts, chunk: Chunk) => openPartsTransition(chunk)(open);

const nothingOpen = ({ text, reasoning, toolInputs, toolOutputs }: OpenParts) =>
  HashSet.size(text) + HashSet.size(reasoning) + HashSet.size(toolInputs) === 0 &&
  HashMap.isEmpty(toolOutputs);

const segmentTiming = (timing: AgentMessageTiming, offset: number) => {
  const steps = Array.drop(timing.steps, offset);
  const startedAt = Option.match(Array.head(steps), {
    onNone: () => timing.startedAt,
    onSome: (step) => step.startedAt,
  });

  return {
    ...timing,
    startedAt,
    steps,
    ...(timing.tools !== undefined && {
      tools: Record.filter(timing.tools, (tool) => tool.startedAt >= startedAt),
    }),
  };
};

const segmentMetadata = (metadata: Metadata, offset: number) =>
  metadata.timing === undefined || offset === 0
    ? metadata
    : { ...metadata, timing: segmentTiming(metadata.timing, offset) };

export const segmentRelativeChunk = (chunk: Chunk, offset: number) =>
  Match.value(chunk).pipe(
    Match.when({ type: "message-metadata" }, (metadataChunk) => ({
      ...metadataChunk,
      messageMetadata: segmentMetadata(metadataChunk.messageMetadata, offset),
    })),
    Match.when(
      { type: Match.is("start", "finish"), messageMetadata: Match.defined },
      (boundaryChunk) => ({
        ...boundaryChunk,
        messageMetadata: segmentMetadata(boundaryChunk.messageMetadata, offset),
      }),
    ),
    Match.orElse(() => chunk),
  );

const stepOffsetOf = (chunk: Chunk) =>
  Match.value(chunk).pipe(
    Match.when({ type: Match.is("start", "finish", "message-metadata") }, ({ messageMetadata }) =>
      Option.map(Option.fromNullable(messageMetadata?.timing), ({ steps }) =>
        Math.max(0, steps.length - 1),
      ),
    ),
    Match.orElse(() => Option.none<number>()),
  );

const publishStepOffset = (target: Ref.Ref<number> | undefined, offset: Option.Option<number>) =>
  Option.match(Option.all([Option.fromNullable(target), offset]), {
    onNone: () => Effect.void,
    onSome: ([ref, value]) => Ref.set(ref, value),
  });

interface SplitterState {
  readonly buffer: ReadonlyArray<Chunk>;
  readonly seed: AgentUIMessage | undefined;
  readonly open: OpenParts;
  readonly stepOffset: Option.Option<number>;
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

interface SplitAtBoundaryOptions {
  readonly state: SplitterState;
  readonly chunk: Chunk;
  readonly signal: SteerBoundarySignal;
  readonly passthrough: SplitterOutput;
  readonly split: SplitSteerSegmentsOptions;
}

const splitAtBoundary = Effect.fn("ai.splitSteerSegments.split")(function* ({
  state,
  chunk,
  signal,
  passthrough,
  split,
}: SplitAtBoundaryOptions) {
  const observability = yield* AiObservability;

  const boundaryNow = yield* Clock.currentTimeMillis;
  const folded = yield* foldSegment(state.buffer, state.seed);

  if (Option.isNone(folded)) return passthrough;

  yield* Ref.set(split.boundary, Option.none<SteerBoundarySignal>());

  const settled = yield* persistAssistantSegment({
    chatId: split.chatId,
    segmentMessage: folded.value,
    boundaryNow,
    nextSegment: {
      id: signal.nextSegmentId,
      startedAt: signal.startedAt,
      triggeredById: signal.triggeredById,
    },
    modelProvider: split.modelProvider,
    modelId: split.modelId,
    reasoningEffort: split.reasoningEffort,
    writer: split.writer,
  });
  yield* Ref.set(split.currentReplyMessageId, signal.nextSegmentId);

  yield* observability.captureSpan({
    name: SEGMENT_SPAN_NAMES[signal.reason],
    input: {
      conversation_id: split.chatId,
      previous_message_id: folded.value.id,
      next_message_id: signal.nextSegmentId,
      triggered_by_member_id: signal.triggeredById,
    },
    latencyMs: boundaryNow - signal.startedAt,
    startedAt: signal.startedAt,
    properties: { feature: "agent", conversation_id: split.chatId },
  });

  const finishChunk = {
    type: "finish",
    messageMetadata: settled.metadata,
  } as Chunk;
  const startChunk = {
    type: "start",
    messageId: signal.nextSegmentId,
    messageMetadata: {
      timing: { startedAt: signal.startedAt, steps: [] },
    },
  } as Chunk;

  const splitOutput: SplitterOutput = [
    {
      buffer: [startChunk, chunk],
      seed: undefined,
      open: trackOpenParts(state.open, chunk),
      stepOffset: Option.none(),
    },
    [finishChunk, startChunk, chunk],
  ];

  return splitOutput;
});

export const splitSteerSegments = <E, R>(
  stream: Stream.Stream<Chunk, E, R>,
  options: SplitSteerSegmentsOptions,
) => {
  const initial: SplitterState = {
    buffer: [],
    seed: options.seedMessage,
    open: NOTHING_OPEN,
    stepOffset: Option.some(0),
  };

  return stream.pipe(
    Stream.mapAccumEffect(initial, (state, incoming) =>
      Effect.gen(function* () {
        const stepOffset = Option.orElse(state.stepOffset, () => stepOffsetOf(incoming));
        const chunk = Option.match(stepOffset, {
          onNone: () => incoming,
          onSome: (offset) => segmentRelativeChunk(incoming, offset),
        });
        const armed = yield* Ref.get(options.boundary);
        const passthrough: SplitterOutput = [
          {
            buffer: [...state.buffer, chunk],
            seed: state.seed,
            open: trackOpenParts(state.open, chunk),
            stepOffset,
          },
          [chunk],
        ];

        yield* Effect.when(publishStepOffset(options.segmentStepOffset, stepOffset), () =>
          Option.isNone(state.stepOffset),
        );

        if (Option.isNone(armed) || chunk.type !== "start-step") return passthrough;
        if (!nothingOpen(state.open)) return passthrough;

        return yield* splitAtBoundary({
          state,
          chunk,
          signal: armed.value,
          passthrough,
          split: options,
        }).pipe(
          Effect.catchAllCause((cause) =>
            Effect.logWarning("Assistant segment split failed, continuing without a split", {
              cause,
              chatId: options.chatId,
            }).pipe(
              Effect.zipRight(Ref.set(options.boundary, Option.none<SteerBoundarySignal>())),
              Effect.zipRight(
                Effect.flatMap(Ref.get(options.currentReplyMessageId), options.writer.reopen),
              ),
              Effect.as(passthrough),
            ),
          ),
        );
      }),
    ),
    Stream.flattenIterables,
  );
};
