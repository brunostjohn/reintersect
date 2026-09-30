import type { TranscriptLine, TranscriptSegment } from "./types";
import { Array, Option, pipe } from "effect";

const DEFAULT_TURN_GAP_MS = 3000;

const pad = (value: number) => value.toString().padStart(2, "0");

export const formatCallTimestamp = (ms: number) => {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours === 0) return `${minutes}:${pad(seconds)}`;

  return `${hours}:${pad(minutes)}:${pad(seconds)}`;
};

export const renderTranscriptLine = ({ name, startMs, seq, text }: TranscriptLine) =>
  `${name} (${formatCallTimestamp(startMs)}) [s${seq}]: ${text}`;

export const groupTranscriptSegments = <Segment extends TranscriptSegment>(
  segments: readonly Segment[],
  options?: { readonly gapMs?: number },
) => {
  const gapMs = options?.gapMs ?? DEFAULT_TURN_GAP_MS;

  const startsTurn = Array.map(segments, (segment, index) =>
    pipe(
      Array.get(segments, index - 1),
      Option.match({
        onNone: () => true,
        onSome: (previous) =>
          previous.participantId !== segment.participantId ||
          segment.startMs - previous.endMs >= gapMs,
      }),
    ),
  );

  const turnIds = pipe(
    Array.scan(startsTurn, -1, (turnId, starts) => (starts ? turnId + 1 : turnId)),
    Array.drop(1),
  );

  return pipe(
    Array.zip(segments, turnIds),
    Array.match({
      onEmpty: () => [],
      onNonEmpty: Array.groupWith(([, left], [, right]) => left === right),
    }),
    Array.map((turn) => {
      const members = Array.map(turn, ([segment]) => segment);
      const first = Array.headNonEmpty(members);

      return {
        participantId: first.participantId,
        startMs: first.startMs,
        endMs: Math.max(...Array.map(members, (segment) => segment.endMs)),
        segments: members,
      };
    }),
  );
};
