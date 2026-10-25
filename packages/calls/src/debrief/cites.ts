import type { CallSummary } from "#schema/summary";
import { Array, Option, pipe } from "effect";

const SEGMENT_CITE = /^s(\d+)$/;

export const segmentCiteSeq = (cite: string) =>
  pipe(
    Option.fromNullable(SEGMENT_CITE.exec(cite)),
    Option.map(([, seq]) => Number(seq)),
  );

export const summaryCitedSeqs = (summary: CallSummary) =>
  pipe(
    [
      ...summary.overview.cites,
      ...Array.flatMap(summary.topics, ({ items }) => Array.flatMap(items, ({ cites }) => cites)),
      ...Array.flatMap(summary.nextSteps, ({ cites }) => cites),
    ],
    Array.filterMap(segmentCiteSeq),
    Array.dedupe,
  );

export const segmentCiteSeqs = (cites: ReadonlyArray<string>) =>
  Array.filterMap(cites, segmentCiteSeq);
