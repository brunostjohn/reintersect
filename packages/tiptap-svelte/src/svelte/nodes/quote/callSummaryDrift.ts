import type { CallSummaryTarget } from "@reintersect/effect/schema/externalReferences";
import { Array, Match, Predicate, Record } from "effect";

const WHITESPACE_RUN = /\s+/gu;

const SUMMARY_COLUMN_TARGETS: ReadonlySet<CallSummaryTarget["_tag"]> = new Set([
  "overview",
  "item",
  "nextStep",
]);

const normalizedText = (text: string) => text.replaceAll(WHITESPACE_RUN, " ").trim();

const summaryTexts = (value: unknown): ReadonlyArray<string> =>
  Match.value(value).pipe(
    Match.when(Predicate.isString, (text) => [normalizedText(text)]),
    Match.when(Predicate.isIterable, (items) =>
      Array.flatMap(Array.fromIterable(items), summaryTexts),
    ),
    Match.when(Predicate.isRecord, (record) => Array.flatMap(Record.values(record), summaryTexts)),
    Match.orElse(() => []),
  );

export interface CallSummaryQuoteDriftOptions {
  readonly summary: unknown;
  readonly target: CallSummaryTarget;
  readonly lines: ReadonlyArray<string>;
}

export const callSummaryQuoteDrifted = ({
  summary,
  target,
  lines,
}: CallSummaryQuoteDriftOptions) => {
  const texts = summaryTexts(summary);

  return (
    SUMMARY_COLUMN_TARGETS.has(target._tag) &&
    Array.isNonEmptyReadonlyArray(texts) &&
    Array.some(lines, (line) => !Array.some(texts, (text) => text.includes(normalizedText(line))))
  );
};
