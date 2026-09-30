import type { CallMinuteCovered } from "@reintersect/agent-memory/prompts";
import type { LiveTranscriptSegment, MinuteAgendaCoverage } from "./types";
import { Array, HashMap, Option, pipe, String } from "effect";
import { safeText } from "#memory/callTurns";

export const AGENDA_QUOTE_MIN_WORDS = 3;
export const AGENDA_COVERED_QUOTE_MAX_CHARS = 240;

const CURLY_SINGLE = /[‘’]/gu;
const CURLY_DOUBLE = /[“”]/gu;
const WHITESPACE_RUN = /\s+/gu;
const EDGE_PUNCTUATION = /^[\s"'`.,!?;:…-]+|[\s"'`.,!?;:…-]+$/gu;

export const quotableFinals = (segments: ReadonlyArray<LiveTranscriptSegment>) =>
  Array.filter(segments, ({ final, seq }) => final && seq >= 0);

export const normalizeSpoken = (text: string) =>
  text
    .replace(CURLY_SINGLE, "'")
    .replace(CURLY_DOUBLE, '"')
    .toLowerCase()
    .replace(WHITESPACE_RUN, " ")
    .replace(EDGE_PUNCTUATION, "")
    .trim();

export interface GroundQuoteOptions {
  readonly quote: string;
  readonly finals: ReadonlyArray<LiveTranscriptSegment>;
}

export const groundQuote = ({ quote, finals }: GroundQuoteOptions) => {
  const needle = normalizeSpoken(quote);

  if (needle.split(" ").filter(String.isNonEmpty).length < AGENDA_QUOTE_MIN_WORDS) {
    return Option.none<LiveTranscriptSegment>();
  }

  return Array.findFirst(finals, ({ text }) => normalizeSpoken(text).includes(needle));
};

export interface GroundCoverageOptions {
  readonly covered: ReadonlyArray<CallMinuteCovered>;
  readonly handles: HashMap.HashMap<string, string>;
  readonly finals: ReadonlyArray<LiveTranscriptSegment>;
}

export const groundCoverage = ({ covered, handles, finals }: GroundCoverageOptions) =>
  pipe(
    covered,
    Array.filterMap(({ item, quote }) =>
      Option.all({
        itemId: HashMap.get(handles, item.trim().toLowerCase()),
        segment: groundQuote({ quote, finals }),
      }),
    ),
    Array.dedupeWith((left, right) => left.itemId === right.itemId),
    Array.map(
      ({ itemId, segment }): MinuteAgendaCoverage => ({
        itemId,
        seq: segment.seq,
        quote: safeText(segment.text).slice(0, AGENDA_COVERED_QUOTE_MAX_CHARS),
      }),
    ),
  );
