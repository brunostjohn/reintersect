import type { InferUIMessageChunk } from "ai";
import type { AgentMessageTiming, AgentUIMessage, Metadata } from "#exports/ai/index";
import { Array, Match, Option, Record } from "effect";

type Chunk = InferUIMessageChunk<AgentUIMessage>;

interface SegmentRelativeOptions {
  readonly offset: number;
  readonly startedAt?: number;
}

const segmentTiming = (timing: AgentMessageTiming, options: SegmentRelativeOptions) => {
  const selected = Array.drop(timing.steps, options.offset);
  const startedAt = Math.max(
    options.startedAt ?? 0,
    Option.match(Array.head(selected), {
      onNone: () => timing.startedAt,
      onSome: (step) => step.startedAt,
    }),
  );
  const steps = Array.modify(selected, 0, (step) => ({
    ...step,
    startedAt,
    finishedAt: Math.max(startedAt, step.finishedAt),
  }));

  return {
    ...timing,
    startedAt,
    steps,
    ...(timing.tools !== undefined && {
      tools: Record.filter(timing.tools, (tool) => tool.startedAt >= startedAt),
    }),
  };
};

const segmentMetadata = (metadata: Metadata, options: SegmentRelativeOptions) =>
  metadata.timing === undefined || (options.offset === 0 && options.startedAt === undefined)
    ? metadata
    : { ...metadata, timing: segmentTiming(metadata.timing, options) };

export const segmentRelativeChunk = (chunk: Chunk, options: SegmentRelativeOptions) =>
  Match.value(chunk).pipe(
    Match.when({ type: "message-metadata" }, (metadataChunk) => ({
      ...metadataChunk,
      messageMetadata: segmentMetadata(metadataChunk.messageMetadata, options),
    })),
    Match.when(
      { type: Match.is("start", "finish"), messageMetadata: Match.defined },
      (boundaryChunk) => ({
        ...boundaryChunk,
        messageMetadata: segmentMetadata(boundaryChunk.messageMetadata, options),
      }),
    ),
    Match.orElse(() => chunk),
  );
