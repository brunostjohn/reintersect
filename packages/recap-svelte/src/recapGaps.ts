import type { RecapOffRecordGap, RecapTranscriptSegment } from "./types";
import { Array } from "effect";

export interface RecapGapsAroundOptions {
  readonly gaps: readonly RecapOffRecordGap[];
  readonly segment: RecapTranscriptSegment;
  readonly previous: RecapTranscriptSegment | null | undefined;
  readonly next: RecapTranscriptSegment | null | undefined;
}

export const recapGapsAround = ({ gaps, segment, previous, next }: RecapGapsAroundOptions) => ({
  before:
    previous === null
      ? []
      : Array.filter(
          gaps,
          ({ startMs }) =>
            (previous === undefined || previous.startMs < startMs) && startMs <= segment.startMs,
        ),
  after: next === undefined ? Array.filter(gaps, ({ startMs }) => startMs > segment.startMs) : [],
});
