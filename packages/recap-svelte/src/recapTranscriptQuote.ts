import type {
  RecapSegmentSlice,
  RecapTranscriptQuote,
  RecapTranscriptQuoteOptions,
  RecapTranscriptSegment,
  RecapTranscriptSelection,
} from "./types";
import { groupTranscriptSegments } from "@reintersect/calls";
import { CALL_QUOTE_MAX_SEGMENT_SPAN, snapToWordBoundaries } from "@reintersect/tiptap/isomorphic";
import { Array, Option, Order, pipe } from "effect";
import { elementOf, textOffsetWithin } from "./recapClipDom";

export const RECAP_TRANSCRIPT_SELECTOR = '[data-recap-scroller="transcript"]'; // i18n-ignore: CSS selector

const SEGMENT_SELECTOR = "[data-seg]";

const segmentSlice = (range: Range, element: HTMLElement): Option.Option<RecapSegmentSlice> => {
  const seq = Number(element.dataset.seg);
  const length = element.textContent?.length ?? 0;

  if (!(Number.isInteger(seq) && range.intersectsNode(element))) return Option.none();

  const start = element.contains(range.startContainer)
    ? textOffsetWithin(element, range.startContainer, range.startOffset)
    : 0;
  const end = element.contains(range.endContainer)
    ? textOffsetWithin(element, range.endContainer, range.endOffset)
    : length;

  return Option.liftPredicate({ seq, start, end }, (slice) => slice.end > slice.start);
};

export const readRecapRangeSlices = (range: Range): RecapTranscriptSelection | null => {
  const root = elementOf(range.startContainer)?.closest(RECAP_TRANSCRIPT_SELECTOR);

  if (!root?.contains(range.endContainer)) return null;

  const slices = Array.filterMap(
    Array.fromIterable(root.querySelectorAll<HTMLElement>(SEGMENT_SELECTOR)),
    (element) => segmentSlice(range, element),
  );

  return Array.isNonEmptyReadonlyArray(slices) ? { range, slices } : null;
};

export const readRecapSelection = (selection: Selection | null) =>
  !selection || selection.rangeCount === 0 || selection.isCollapsed
    ? null
    : readRecapRangeSlices(selection.getRangeAt(0));

const bySeq = Order.mapInput(Order.number, (segment: RecapTranscriptSegment) => segment.seq);

const snappedSlices = ({ slices, segments }: RecapTranscriptQuoteOptions) => {
  const texts = new Map(Array.map(segments, ({ seq, text }) => [seq, text] as const));

  return Array.filterMap(slices, ({ seq, start, end }) =>
    pipe(
      Option.fromNullable(seq >= 0 ? texts.get(seq) : undefined),
      Option.map((text) => ({ seq, text, ...snapToWordBoundaries({ text, start, end }) })),
      Option.filter((slice) => slice.text.slice(slice.start, slice.end).trim().length > 0),
    ),
  );
};

export const recapTranscriptQuote = (
  options: RecapTranscriptQuoteOptions,
): Option.Option<RecapTranscriptQuote> => {
  const slices = snappedSlices(options);
  const seqs = Array.map(slices, ({ seq }) => seq);

  if (!Array.isNonEmptyReadonlyArray(seqs)) return Option.none();

  const fromSeq = Math.min(...seqs);
  const toSeq = Math.min(Math.max(...seqs), fromSeq + CALL_QUOTE_MAX_SEGMENT_SPAN);
  const kept = new Map(Array.map(slices, (slice) => [slice.seq, slice] as const));
  const inRange = pipe(
    Array.filter(options.segments, ({ seq }) => seq >= fromSeq && seq <= toSeq),
    Array.sort(bySeq),
  );

  const words = (segment: RecapTranscriptSegment) => {
    const slice = kept.get(segment.seq);
    const start = slice && segment.seq === fromSeq ? slice.start : 0;
    const end = slice && segment.seq === toSeq ? slice.end : segment.text.length;

    return segment.text.slice(start, end).trim();
  };

  const attributed = Option.all(
    Array.map(groupTranscriptSegments(inRange), (turn) =>
      pipe(
        Option.fromNullable(options.speakers.get(turn.participantId)),
        Option.map(({ name }) => ({
          name,
          text: Array.join(Array.filter(Array.map(turn.segments, words), Boolean), " "),
        })),
        Option.filter(({ text }) => text.length > 0),
      ),
    ),
  );

  return Option.all({
    first: Array.head(inRange),
    turns: Option.filter(attributed, Array.isNonEmptyArray),
  }).pipe(
    Option.map(({ first, turns }) => ({
      fromSeq,
      toSeq: Math.max(...Array.map(inRange, ({ seq }) => seq)),
      startMs: first.startMs,
      turns,
    })),
  );
};
