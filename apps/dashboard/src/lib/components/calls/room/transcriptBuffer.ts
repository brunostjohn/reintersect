import type { CallRewindLine, CallTranscriptLine } from "$lib/components/calls/types";
import { groupTranscriptSegments } from "@reintersect/calls";
import { Array, Option, Order, pipe } from "effect";

export const TRANSCRIPT_BUFFER_WINDOW_MS = 120_000;

export const TRANSCRIPT_BUFFER_MAX_LINES = 200;

export const REWIND_WINDOW_MS = 20_000;

const byCallTime = Order.combine(
  Order.mapInput(Order.number, (line: CallTranscriptLine) => line.startMs),
  Order.mapInput(Order.number, (line: CallTranscriptLine) => line.seq),
);

const newestEndMs = (lines: readonly CallTranscriptLine[]) =>
  Array.reduce(lines, Number.NEGATIVE_INFINITY, (newest, line) => Math.max(newest, line.endMs));

export const reduceTranscript = (
  lines: readonly CallTranscriptLine[],
  segment: CallTranscriptLine,
) => {
  const existing = Array.findFirst(lines, (line) => line.id === segment.id);

  if (Option.exists(existing, (line) => line.final && !segment.final)) return lines;

  const merged = pipe(
    lines,
    Array.filter((line) => line.id !== segment.id),
    Array.append(segment),
    Array.sort(byCallTime),
  );
  const horizonMs = newestEndMs(merged) - TRANSCRIPT_BUFFER_WINDOW_MS;

  return pipe(
    merged,
    Array.filter((line) => line.endMs >= horizonMs),
    Array.takeRight(TRANSCRIPT_BUFFER_MAX_LINES),
  );
};

export const rewindLines = (lines: readonly CallTranscriptLine[]) => {
  const horizonMs = newestEndMs(lines) - REWIND_WINDOW_MS;
  const recent = pipe(
    lines,
    Array.filter((line) => line.endMs > horizonMs),
    Array.map((line) => ({ ...line, participantId: line.participantIdentity, line })),
  );

  return Array.filterMap(groupTranscriptSegments(recent), (turn) =>
    Option.map(
      Array.head(turn.segments),
      (first): CallRewindLine => ({
        id: first.id,
        participantIdentity: turn.participantId,
        name: first.name,
        startMs: turn.startMs,
        endMs: turn.endMs,
        segments: Array.map(turn.segments, ({ line }) => line),
      }),
    ),
  );
};
