import type { UIMessageChunk } from "ai";
import { Data, Effect, HashSet, Option, Ref, Schema, Stream } from "effect";

type ResumeSegment = Data.TaggedEnum<{
  Forwarding: Record<never, never>;
  Dropping: Record<never, never>;
  Skipping: { readonly held: Option.Option<UIMessageChunk> };
}>;

const ResumeSegment = Data.taggedEnum<ResumeSegment>();

type SegmentOutput = readonly [ResumeSegment, ReadonlyArray<UIMessageChunk>];

type StartChunk = Extract<UIMessageChunk, { type: "start" }>;

const StreamCursorChunk = Schema.Struct({
  type: Schema.Literal("data-streamCursor"),
  data: Schema.Struct({ messageId: Schema.String, step: Schema.NonNegativeInt }),
});

const STEP_CONTENT_CHUNK_TYPES = HashSet.fromIterable<UIMessageChunk["type"]>([
  "text-start",
  "text-delta",
  "text-end",
  "reasoning-start",
  "reasoning-delta",
  "reasoning-end",
  "reasoning-file",
  "custom",
  "tool-input-start",
  "tool-input-delta",
  "tool-input-available",
  "tool-input-error",
  "tool-approval-request",
  "tool-approval-response",
  "tool-output-available",
  "tool-output-error",
  "tool-output-denied",
  "source-url",
  "source-document",
  "file",
  "start-step",
  "finish-step",
  "reset-step",
]);

const isStepContent = (chunk: UIMessageChunk) =>
  chunk.type.startsWith("data-") || HashSet.has(STEP_CONTENT_CHUNK_TYPES, chunk.type);

interface ResumeTarget {
  readonly messageId: string;
  readonly step: number;
}

interface FilterResumeStreamOptions<E, R, SealedError, SealedRequirements> {
  readonly chunks: Stream.Stream<UIMessageChunk, E, R>;
  readonly resume: Option.Option<ResumeTarget>;
  readonly isSealed: (messageId: string) => Effect.Effect<boolean, SealedError, SealedRequirements>;
}

export const filterResumeStream = <E, R, SealedError, SealedRequirements>({
  chunks,
  resume,
  isSealed,
}: FilterResumeStreamOptions<E, R, SealedError, SealedRequirements>) => {
  if (Option.isNone(resume)) return chunks;

  const { messageId, step } = resume.value;

  const resumesHere = (chunk: UIMessageChunk) =>
    Schema.is(StreamCursorChunk)(chunk) &&
    chunk.data.messageId === messageId &&
    chunk.data.step >= step;

  const skip = (held: Option.Option<UIMessageChunk>, chunk: UIMessageChunk): SegmentOutput => {
    if (resumesHere(chunk)) return [ResumeSegment.Forwarding(), [...Option.toArray(held), chunk]];
    if (chunk.type === "message-metadata")
      return [ResumeSegment.Skipping({ held: Option.some(chunk) }), []];
    if (isStepContent(chunk)) return [ResumeSegment.Skipping({ held }), []];

    return [ResumeSegment.Skipping({ held: Option.none() }), [...Option.toArray(held), chunk]];
  };

  const continueSegment = (segment: ResumeSegment, chunk: UIMessageChunk) =>
    ResumeSegment.$match(segment, {
      Forwarding: (): SegmentOutput => [segment, [chunk]],
      Dropping: (): SegmentOutput => [segment, []],
      Skipping: ({ held }) => skip(held, chunk),
    });

  const enterMessage = (start: StartChunk) => {
    if (start.messageId === messageId)
      return Effect.succeed<SegmentOutput>([
        ResumeSegment.Skipping({ held: Option.none() }),
        [start],
      ]);
    if (start.messageId === undefined)
      return Effect.succeed<SegmentOutput>([ResumeSegment.Forwarding(), [start]]);

    return Effect.map(
      isSealed(start.messageId),
      (sealed): SegmentOutput =>
        sealed ? [ResumeSegment.Dropping(), []] : [ResumeSegment.Forwarding(), [start]],
    );
  };

  const advance = (segment: ResumeSegment, chunk: UIMessageChunk) =>
    chunk.type === "start" ? enterMessage(chunk) : Effect.succeed(continueSegment(segment, chunk));

  return Stream.unwrap(
    Effect.gen(function* () {
      const received = yield* Ref.make(0);
      const forwarded = yield* Ref.make(0);

      return chunks.pipe(
        Stream.tap(() => Ref.update(received, (count) => count + 1)),
        Stream.mapAccumEffect(ResumeSegment.Forwarding(), advance),
        Stream.flattenIterables,
        Stream.tap(() => Ref.update(forwarded, (count) => count + 1)),
        Stream.ensuring(
          Effect.gen(function* () {
            const receivedCount = yield* Ref.get(received);
            const forwardedCount = yield* Ref.get(forwarded);

            yield* Effect.annotateCurrentSpan({
              "chat.resume_forwarded_chunks": forwardedCount,
              "chat.resume_dropped_chunks": receivedCount - forwardedCount,
            });
          }),
        ),
      );
    }),
  ).pipe(
    Stream.withSpan("chat.stream.resume", {
      attributes: { "chat.resume_message_id": messageId, "chat.resume_step": step },
    }),
  );
};
