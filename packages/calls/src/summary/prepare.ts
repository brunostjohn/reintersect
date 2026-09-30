import type { CallSummaryInput } from "./types";
import { Array, Option, pipe } from "effect";
import { renderTranscriptTurns } from "./context";
import { buildCallSummaryChunkPrompt, buildCallSummaryPrompt } from "./prompt";
import {
  CHUNK_OVERLAP_TOKENS,
  estimateLineTokens,
  estimateTokens,
  SINGLE_PASS_TOKEN_LIMIT,
  TRANSCRIPT_CHUNK_TOKEN_BUDGET,
} from "./tokens";

interface ChunkAccumulator {
  readonly closed: readonly (readonly string[])[];
  readonly current: readonly string[];
  readonly freshTokens: number;
}

const sumTokens = (lines: readonly string[]) =>
  Array.reduce(lines, 0, (total, line) => total + estimateLineTokens(line));

const overlapTail = (lines: readonly string[]) => {
  const count = pipe(
    Array.reverse(lines),
    Array.map(estimateLineTokens),
    Array.scan(0, (total, tokens) => total + tokens),
    Array.takeWhile((before) => before < CHUNK_OVERLAP_TOKENS),
    Array.length,
  );

  return Array.takeRight(lines, Math.max(1, count));
};

const packUnit = (accumulator: ChunkAccumulator, unit: readonly string[]) => {
  const tokens = sumTokens(unit);

  if (
    accumulator.freshTokens === 0 ||
    accumulator.freshTokens + tokens <= TRANSCRIPT_CHUNK_TOKEN_BUDGET
  ) {
    return {
      ...accumulator,
      current: [...accumulator.current, ...unit],
      freshTokens: accumulator.freshTokens + tokens,
    };
  }

  return {
    closed: [...accumulator.closed, accumulator.current],
    current: [...overlapTail(accumulator.current), ...unit],
    freshTokens: tokens,
  };
};

export const chunkTranscriptTurns = (turns: readonly (readonly string[])[]) => {
  const packed = pipe(
    turns,
    Array.flatMap((turn) =>
      sumTokens(turn) > TRANSCRIPT_CHUNK_TOKEN_BUDGET ? Array.map(turn, Array.of) : [turn],
    ),
    Array.reduce<ChunkAccumulator, readonly string[]>(
      { closed: [], current: [], freshTokens: 0 },
      packUnit,
    ),
  );

  return packed.freshTokens === 0 ? packed.closed : [...packed.closed, packed.current];
};

const heardWithin = (input: CallSummaryInput, seqs: readonly number[]) => {
  const shown = new Set(seqs);

  return {
    ...input,
    liveItems: Array.filter(input.liveItems, (item) => shown.has(item.seq)),
    struckLiveItems: Array.filter(input.struckLiveItems, (item) => shown.has(item.seq)),
  };
};

const chunkPrompts = (input: CallSummaryInput, segmentSeqs: readonly number[]) => {
  const turns = renderTranscriptTurns(input);
  const lineSeqs = new Map(Array.zip(Array.flatten(turns), segmentSeqs));
  const transcriptChunks = chunkTranscriptTurns(turns);

  return Array.map(transcriptChunks, (transcript, index) =>
    buildCallSummaryChunkPrompt({
      input: heardWithin(
        input,
        Array.filterMap(transcript, (line) => Option.fromNullable(lineSeqs.get(line))),
      ),
      transcript,
      part: index + 1,
      parts: transcriptChunks.length,
    }),
  );
};

export const prepareCallSummaryInput = (input: CallSummaryInput) => {
  const segmentSeqs = Array.map(input.segments, (segment) => segment.seq);
  const prompt = buildCallSummaryPrompt(heardWithin(input, segmentSeqs));
  const tokenEstimate = estimateTokens(prompt);

  const chunks = tokenEstimate <= SINGLE_PASS_TOKEN_LIMIT ? [] : chunkPrompts(input, segmentSeqs);

  return {
    prompt,
    chunks,
    tokenEstimate,
    handles: Array.map(input.participants, (participant) => participant.handle),
    segmentSeqs,
    external: Array.some(
      input.participants,
      (participant) =>
        participant.kind === "guest" &&
        (participant.emailDomain === null ||
          participant.emailDomain !== input.workspaceEmailDomain),
    ),
  };
};
