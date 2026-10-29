import { Array, Option, String } from "effect";
import { SENTENCE_BREAK } from "#voice/check";

export interface TextSpan {
  readonly start: number;
  readonly end: number;
}

export interface SegmentSentence {
  readonly start: number;
  readonly paragraph: number;
  readonly text: string;
  readonly cites: ReadonlyArray<string>;
}

type ParsedSentence = Omit<SegmentSentence, "paragraph">;

interface CiteGroup {
  readonly span: TextSpan;
  readonly cites: ReadonlyArray<string>;
  readonly tail: string;
}

const CITE_MARKER = /\[\[([^\]]*)\]\]/g;

const TRAILING_PUNCTUATION = /^[.!?]+/;

const CITE_SEPARATOR = /[\s,]+/;

const SENTENCE_BREAKS = new RegExp(SENTENCE_BREAK.source, "g");

const PARAGRAPH_BREAKS = /\n+/g;

const NO_SENTENCES: ReadonlyArray<ParsedSentence> = [];

const trimmedSpan = (text: string, { start, end }: TextSpan) => {
  const slice = text.slice(start, end);
  const lead = slice.length - slice.trimStart().length;
  const body = slice.trim();

  return Option.liftPredicate(
    { start: start + lead, end: start + lead + body.length },
    () => body !== "",
  );
};

export const sentenceSpans = (text: string, { start, end }: TextSpan) => {
  const slice = text.slice(start, end);
  const breaks = Array.fromIterable(slice.matchAll(SENTENCE_BREAKS));
  const starts = [0, ...Array.map(breaks, (match) => match.index + match[0].length)];
  const ends = [...Array.map(breaks, ({ index }) => index), slice.length];

  return Array.filterMap(Array.zip(starts, ends), ([from, to]) =>
    trimmedSpan(text, { start: start + from, end: start + to }),
  );
};

const citeKeys = (raw: string) =>
  Array.dedupe(Array.filter(raw.split(CITE_SEPARATOR), String.isNonEmpty));

const citeGroups = (text: string) =>
  Array.mapAccum(Array.fromIterable(text.matchAll(CITE_MARKER)), 0, (from, match) => {
    const markerEnd = match.index + match[0].length;
    const tail = Option.getOrElse(
      Option.map(
        Option.fromNullable(TRAILING_PUNCTUATION.exec(text.slice(markerEnd))),
        ([punctuation]) => punctuation,
      ),
      () => "",
    );

    return [
      markerEnd + tail.length,
      { span: { start: from, end: match.index }, cites: citeKeys(match[1]), tail },
    ] as const;
  });

const uncited = (text: string, span: TextSpan): ParsedSentence => ({
  start: span.start,
  text: text.slice(span.start, span.end),
  cites: [],
});

const withCites = (sentence: ParsedSentence, group: CiteGroup): ParsedSentence => ({
  ...sentence,
  text: `${sentence.text}${group.tail}`,
  cites: Array.dedupe([...sentence.cites, ...group.cites]),
});

const groupSentences =
  (text: string) => (sentences: ReadonlyArray<ParsedSentence>, group: CiteGroup) =>
    Array.match(sentenceSpans(text, group.span), {
      onEmpty: () =>
        Array.match(sentences, {
          onEmpty: () => sentences,
          onNonEmpty: (done) => [
            ...Array.initNonEmpty(done),
            withCites(Array.lastNonEmpty(done), group),
          ],
        }),
      onNonEmpty: (spans) => [
        ...sentences,
        ...Array.map(Array.initNonEmpty(spans), (span) => uncited(text, span)),
        withCites(uncited(text, Array.lastNonEmpty(spans)), group),
      ],
    });

const withParagraphs = (text: string, sentences: ReadonlyArray<ParsedSentence>) => {
  const breaks = Array.map(
    Array.fromIterable(text.matchAll(PARAGRAPH_BREAKS)),
    ({ index }) => index,
  );

  return Option.match(Array.head(sentences), {
    onNone: () => Array.empty<SegmentSentence>(),
    onSome: (first) =>
      Array.map(
        sentences,
        (sentence): SegmentSentence => ({
          ...sentence,
          paragraph: Array.filter(breaks, (at) => at > first.start && at < sentence.start).length,
        }),
      ),
  });
};

export interface ParseSegmentOptions {
  readonly text: string;
  readonly final: boolean;
}

export const parseSegment = ({ text, final }: ParseSegmentOptions) => {
  const [cursor, groups] = citeGroups(text);
  const cited = Array.reduce(groups, NO_SENTENCES, groupSentences(text));
  const rest = final
    ? Array.map(sentenceSpans(text, { start: cursor, end: text.length }), (span) =>
        uncited(text, span),
      )
    : [];

  return withParagraphs(text, [...cited, ...rest]);
};
