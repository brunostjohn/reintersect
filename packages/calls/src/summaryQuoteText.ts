import type { CallDebrief, CallDebriefTarget } from "#schema/debrief";
import type { CallSummary, CallSummaryItem } from "#schema/summary";
import { Array, Match, Option, pipe } from "effect";
import { callDebriefRef } from "#debrief/refs";

const WHITESPACE_RUN_PATTERN = /\s+/gu;

const TRAILING_PAUSE_PATTERN = /[,;:]+$/u;

const WORD_CHARACTER_BEFORE_PATTERN = /[\p{L}\p{M}\p{N}]$/u;

const WORD_CHARACTER_AFTER_PATTERN = /^[\p{L}\p{M}\p{N}]/u;

type CallSummaryQuoteTarget =
  | CallDebriefTarget
  | { readonly _tag: "overview" }
  | { readonly _tag: "debriefLede" }
  | { readonly _tag: "debriefAnnotation"; readonly index: number }
  | { readonly _tag: "debriefCarried"; readonly memoryId: string };

type QuotePlace = "only" | "first" | "middle" | "last";

interface QuotableRow {
  readonly key: string;
  readonly texts: Array.NonEmptyReadonlyArray<string>;
  readonly after: Option.Option<ReadonlyArray<string>>;
  readonly dropsLead: boolean;
}

interface QuoteState {
  readonly row: QuotableRow;
  readonly field: number;
  readonly visited: ReadonlyArray<string>;
}

const OVERVIEW = { _tag: "overview" } as const;

const targetKey = (target: CallSummaryQuoteTarget) =>
  Match.valueTags(target, {
    overview: () => "overview",
    item: callDebriefRef,
    nextStep: callDebriefRef,
    debriefLede: () => "lede",
    debriefAnnotation: ({ index }) => `annotation:${index}`,
    debriefCarried: ({ memoryId }) => `carried:${memoryId}`,
  });

const quoteText = (text: string) =>
  text
    .normalize("NFKC")
    .replace(WHITESPACE_RUN_PATTERN, " ")
    .trim()
    .toLowerCase()
    .replace(TRAILING_PAUSE_PATTERN, "")
    .trimEnd();

interface QuotableRowOptions {
  readonly target: CallSummaryQuoteTarget;
  readonly texts: ReadonlyArray<string>;
  readonly after?: ReadonlyArray<CallSummaryQuoteTarget>;
  readonly dropsLead?: boolean;
}

const quotableRow = ({ target, texts, after, dropsLead = false }: QuotableRowOptions) =>
  Array.match(
    Array.filter(Array.map(texts, quoteText), (text) => text.length > 0),
    {
      onEmpty: () => Option.none<QuotableRow>(),
      onNonEmpty: (quotable) =>
        Option.some<QuotableRow>({
          key: targetKey(target),
          texts: quotable,
          after: Option.map(Option.fromNullable(after), (targets) => Array.map(targets, targetKey)),
          dropsLead,
        }),
    },
  );

const itemTexts = (item: CallSummaryItem) =>
  Match.value(item).pipe(
    Match.tag("point", ({ text, details }) => [text, ...details]),
    Match.tag("question", ({ text, answer }) => [text, ...Array.fromNullable(answer?.text)]),
    Match.tag("figure", ({ label, value }) => [label, value]),
    Match.orElse(({ text }) => [text]),
  );

const summaryRows = ({ overview, topics, nextSteps }: CallSummary) => [
  quotableRow({ target: OVERVIEW, texts: [overview.text], after: [] }),
  ...Array.flatMap(topics, ({ items }, topic) =>
    Array.map(items, (item, index) =>
      quotableRow({ target: { _tag: "item", topic, item: index }, texts: itemTexts(item) }),
    ),
  ),
  ...Array.map(nextSteps, ({ text }, index) =>
    quotableRow({ target: { _tag: "nextStep", index }, texts: [text] }),
  ),
];

const debriefRows = ({ lede, annotations, carried }: CallDebrief) => [
  ...Array.map(Array.fromNullable(lede), ({ text }) =>
    quotableRow({ target: { _tag: "debriefLede" }, texts: [text], after: [OVERVIEW] }),
  ),
  ...Array.map(annotations, ({ target, text }, index) =>
    quotableRow({
      target: { _tag: "debriefAnnotation", index },
      texts: [text],
      after: [
        target,
        ...Array.filterMap(annotations, (sibling, siblingIndex) =>
          callDebriefRef(sibling.target) === callDebriefRef(target)
            ? Option.some({ _tag: "debriefAnnotation", index: siblingIndex } as const)
            : Option.none(),
        ),
      ],
    }),
  ),
  ...Array.map(carried, ({ memoryId, text }) =>
    quotableRow({ target: { _tag: "debriefCarried", memoryId }, texts: [text], dropsLead: true }),
  ),
];

interface CallSummaryQuotableTextsOptions {
  readonly summary: CallSummary;
  readonly debrief: CallDebrief | null;
}

export const callSummaryQuotableTexts = ({ summary, debrief }: CallSummaryQuotableTextsOptions) =>
  Array.getSomes([...summaryRows(summary), ...(debrief === null ? [] : debriefRows(debrief))]);

interface QuotedSlice {
  readonly text: string;
  readonly start: number;
  readonly end: number;
}

const isWordAligned = ({ text, start, end }: QuotedSlice) =>
  !(
    WORD_CHARACTER_BEFORE_PATTERN.test(text.slice(0, start)) ||
    WORD_CHARACTER_AFTER_PATTERN.test(text.slice(end))
  );

const containsWordAligned = (text: string, line: string) =>
  Array.some(
    Array.range(0, text.length - line.length),
    (start) =>
      text.startsWith(line, start) && isWordAligned({ text, start, end: start + line.length }),
  );

const startsWordAligned = (text: string, line: string) =>
  text.startsWith(line) && isWordAligned({ text, start: 0, end: line.length });

const endsWordAligned = (text: string, line: string) =>
  text.endsWith(line) &&
  isWordAligned({ text, start: text.length - line.length, end: text.length });

interface FitOptions {
  readonly row: QuotableRow;
  readonly text: string;
  readonly line: string;
  readonly place: QuotePlace;
}

const fits = ({ row, text, line, place }: FitOptions) =>
  Match.value(place).pipe(
    Match.when("only", () => containsWordAligned(text, line)),
    Match.when("first", () => endsWordAligned(text, line)),
    Match.when("middle", () => (row.dropsLead ? endsWordAligned(text, line) : text === line)),
    Match.when("last", () =>
      row.dropsLead ? containsWordAligned(text, line) : startsWordAligned(text, line),
    ),
    Match.exhaustive,
  );

const follows = (row: QuotableRow, previous: string) =>
  Option.match(row.after, { onNone: () => true, onSome: (keys) => keys.includes(previous) });

interface QuoteStepOptions {
  readonly rows: ReadonlyArray<QuotableRow>;
  readonly state: QuoteState;
  readonly line: string;
  readonly place: QuotePlace;
}

const quoteSteps = ({ rows, state: { row, field, visited }, line, place }: QuoteStepOptions) =>
  Option.match(Array.get(row.texts, field + 1), {
    onSome: (text) =>
      fits({ row, text, line, place }) ? [{ row, field: field + 1, visited }] : [],
    onNone: () =>
      pipe(
        rows,
        Array.filter(
          (next) =>
            !visited.includes(next.key) &&
            follows(next, row.key) &&
            fits({ row: next, text: Array.headNonEmpty(next.texts), line, place }),
        ),
        Array.map((next) => ({ row: next, field: 0, visited: [...visited, next.key] })),
      ),
  });

interface CallSummaryQuoteMatchOptions {
  readonly rows: ReadonlyArray<QuotableRow>;
  readonly target: CallSummaryQuoteTarget;
  readonly lines: ReadonlyArray<string>;
}

export const callSummaryQuoteMatches = ({ rows, target, lines }: CallSummaryQuoteMatchOptions) => {
  const quoted = Array.map(lines, quoteText);
  const key = targetKey(target);

  if (!Array.every(quoted, (line) => line.length > 0)) return false;

  return Array.match(quoted, {
    onEmpty: () => false,
    onNonEmpty: ([first, ...rest]) => {
      const opening = pipe(
        rows,
        Array.filter((row) => row.key === key),
        Array.flatMap((row) =>
          Array.filterMap(row.texts, (text, field) =>
            fits({ row, text, line: first, place: rest.length === 0 ? "only" : "first" })
              ? Option.some<QuoteState>({ row, field, visited: [row.key] })
              : Option.none(),
          ),
        ),
      );
      const settled = Array.reduce(rest, opening, (states, line, index) =>
        Array.flatMap(states, (state) =>
          quoteSteps({ rows, state, line, place: index === rest.length - 1 ? "last" : "middle" }),
        ),
      );

      return Array.isNonEmptyReadonlyArray(settled);
    },
  });
};
