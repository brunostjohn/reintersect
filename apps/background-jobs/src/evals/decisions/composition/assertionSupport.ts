import type {
  DecidedDecisionExtraction,
  DecisionComposition,
  DecisionCompositionSegment,
  DecisionEvidenceRef,
} from "@reintersect/decisions";
import type {
  CompositionAssertion,
  CompositionAssertionCode,
  CompositionAssertionSeverity,
} from "#evals/decisions/composition/types";
import { Array, HashSet, Option, pipe } from "effect";
import { normalizeEvalText, substantiallyMatches, wordCount } from "#evals/text";

interface CompositionTextSegment {
  readonly evidence: readonly DecisionEvidenceRef[];
  readonly section: string;
  readonly text: string;
}

export interface CompositionSection {
  readonly memberIds: HashSet.HashSet<string>;
  readonly text: string;
  readonly textSegments: readonly CompositionTextSegment[];
  readonly title: string;
}

interface StatementNode {
  readonly id: string;
  readonly statement: string;
  readonly type: DecisionEvidenceRef["type"];
}

export const compositionAssertion = (
  code: CompositionAssertionCode,
  severity: CompositionAssertionSeverity,
  label: string,
  passed: boolean,
): CompositionAssertion => ({ code, label, passed, severity });

const NUMBER_PATTERN = /-?\d+(?:\.\d+)?/gu;
const NUMBER_UNIT =
  "%|(?:percent|milliseconds?|ms|seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|weeks?|months?|years?|dates?|bytes?|kb|mb|gb|tb|requests?|users?|customers?|items?|records?|rows?|times?|x)\\b";
const UNIT_MODIFIER = "(?:(?:full|calendar|business|consecutive)\\s+)*";
const CALENDAR_MONTH =
  "january|february|march|april|may|june|july|august|september|october|november|december";
const DIRECT_NUMBER_CONTEXT = new RegExp(`^${UNIT_MODIFIER}(${NUMBER_UNIT})`, "iu");
const RANGE_NUMBER_CONTEXT = new RegExp(
  `^(?:to|through|and)\\s+-?\\d+(?:\\.\\d+)?\\s+${UNIT_MODIFIER}(${NUMBER_UNIT})`,
  "iu",
);
const PREFIX_NUMBER_CONTEXT = new RegExp(
  `(?:phase|tier|priority|step|option|version|${CALENDAR_MONTH})\\s*$`,
  "iu",
);
const COUNT_RATIO_SUFFIX = /^of\s+-?\d/u;
const CLOCK_SUFFIX = /^:\d{1,2}(?:\s|$)/u;
const CLOCK_PREFIX = /\d{1,2}:\s*$/u;
const ISO_DATE = /\b(\d{4})-(\d{2})-(\d{2})\b/gu;
const RANGE_DASH = /(?<=\d)[-\p{Pd}](?=\d)/gu;
const BETWEEN_RANGE = /\bbetween\s+(-?\d+(?:\.\d+)?)\s+and\s+(-?\d+(?:\.\d+)?)/giu;
const CLAUSE_BOUNDARY = /\.(?!\d)|[!?;]|\b(?:and|but|whereas|while)\b|,(?=\s)/iu;
const FACT_CONTEXT_STOP_WORDS = HashSet.fromIterable([
  "above",
  "after",
  "before",
  "below",
  "current",
  "during",
  "each",
  "every",
  "fell",
  "from",
  "full",
  "increased",
  "minute",
  "minutes",
  "month",
  "months",
  "percent",
  "reached",
  "remained",
  "reported",
  "rose",
  "same",
  "second",
  "seconds",
  "than",
  "that",
  "their",
  "there",
  "these",
  "this",
  "those",
  "under",
  "week",
  "weeks",
  "when",
  "where",
  "which",
  "with",
  "year",
  "years",
]);

const normalizeUnit = (value: string) => {
  const normalized = value
    .toLocaleLowerCase()
    .replace(/^percent$/u, "%")
    .replace(/^(?:milliseconds?|ms)$/u, "ms")
    .replace(/^(?:seconds?|secs?)$/u, "second")
    .replace(/^(?:minutes?|mins?)$/u, "minute")
    .replace(/^(?:hours?|hrs?)$/u, "hour");

  return normalized === "ms" || normalized === "%" ? normalized : normalized.replace(/s$/u, "");
};

const quantitativeClaim = (value: string, match: RegExpExecArray) => {
  const [number] = match;
  const { index } = match;
  const before = value.slice(0, index);
  const after = value.slice(index + number.length).trimStart();
  const currency = before.match(/[$€£¥]\s*$/u)?.[0]?.trim();
  const unit = after.match(DIRECT_NUMBER_CONTEXT)?.[1] ?? after.match(RANGE_NUMBER_CONTEXT)?.[1];
  const clock = CLOCK_SUFFIX.test(after) || CLOCK_PREFIX.test(before);
  const numericValue = Math.abs(Number(number));
  const contextual =
    currency !== undefined ||
    unit !== undefined ||
    clock ||
    PREFIX_NUMBER_CONTEXT.test(before) ||
    COUNT_RATIO_SUFFIX.test(after);

  if (numericValue < 10 && !contextual && !number.includes(".") && !number.startsWith("-")) {
    return Option.none<string>();
  }

  const normalizedUnit = Option.map(Option.fromNullable(unit), normalizeUnit);
  const claimUnit = clock ? Option.some("clock") : normalizedUnit;

  return Option.some(
    [currency, String(Number(number)), Option.getOrUndefined(claimUnit)]
      .filter((part) => part !== undefined)
      .join(" "),
  );
};

const normalizeQuantitativeText = (value: string) =>
  normalizeEvalText(
    value
      .replace(/\bsingle\b/giu, "one")
      .replace(ISO_DATE, "$1$2$3 date")
      .replace(RANGE_DASH, " to ")
      .replace(BETWEEN_RANGE, "$1 to $2"),
  );

const claimContext = (value: string) =>
  pipe(
    value.match(/[\p{L}\p{N}]+/gu) ?? Array.empty<string>(),
    Array.filter((word) => word.length >= 3),
    Array.filter((word) => !/^\d+(?:\.\d+)?$/u.test(word)),
    Array.filter((word) => !HashSet.has(FACT_CONTEXT_STOP_WORDS, word)),
    HashSet.fromIterable,
  );

export interface QuantitativeFact {
  readonly claim: string;
  readonly context: HashSet.HashSet<string>;
}

export const quantitativeFacts = (value: string): readonly QuantitativeFact[] => {
  const normalized = normalizeQuantitativeText(value);

  return pipe(
    normalized.split(CLAUSE_BOUNDARY),
    Array.filter((clause) => clause.trim().length > 0),
    Array.flatMap((clause) => {
      const context = claimContext(clause);
      const matches = Array.fromIterable(clause.matchAll(NUMBER_PATTERN));

      return Array.filterMap(matches, (match) =>
        Option.map(quantitativeClaim(clause, match), (claim) => ({ claim, context })),
      );
    }),
  );
};

export const quantitativeFactsMatch = (left: QuantitativeFact, right: QuantitativeFact) =>
  left.claim === right.claim &&
  (HashSet.size(left.context) === 0 ||
    HashSet.size(right.context) === 0 ||
    HashSet.size(HashSet.intersection(left.context, right.context)) > 0);

export const quantitativeClaims = (value: string) => {
  const normalized = normalizeQuantitativeText(value);
  const matches = Array.fromIterable(normalized.matchAll(NUMBER_PATTERN));

  return pipe(
    matches,
    Array.filterMap((match) => quantitativeClaim(normalized, match)),
    HashSet.fromIterable,
  );
};

export const evidenceRefKey = (reference: DecisionEvidenceRef) =>
  `${reference.type}:${reference.id}`;

const segmentText = (segments: readonly DecisionCompositionSegment[]) =>
  pipe(
    segments,
    Array.map((segment) => (segment.type === "text" ? segment.text : "member")),
    Array.join(" "),
  );

const compositionSection = (
  title: string,
  segments: readonly DecisionCompositionSegment[],
): CompositionSection => ({
  title,
  text: segmentText(segments),
  memberIds: pipe(
    segments,
    Array.filterMap((segment) =>
      segment.type === "member" ? Option.some(segment.memberId) : Option.none(),
    ),
    HashSet.fromIterable,
  ),
  textSegments: Array.filterMap(segments, (segment) =>
    segment.type === "text"
      ? Option.some({ section: title, text: segment.text, evidence: segment.evidence })
      : Option.none(),
  ),
});

export const compositionSections = (composition: DecisionComposition) => [
  compositionSection("summary", composition.summary),
  ...Array.map(composition.context, (section) =>
    compositionSection(section.title, section.content),
  ),
];

export const statementNodes = (extraction: DecidedDecisionExtraction): readonly StatementNode[] => [
  { type: "decision", id: extraction.decision.id, statement: extraction.decision.statement },
  ...Array.map(extraction.goals, (node) => ({
    type: "goal" as const,
    id: node.id,
    statement: node.statement,
  })),
  ...Array.map(extraction.evidence, (node) => ({
    type: "evidence" as const,
    id: node.id,
    statement: node.statement,
  })),
  ...Array.map(extraction.options, (node) => ({
    type: "option" as const,
    id: node.id,
    statement: node.statement,
  })),
  ...Array.map(extraction.unresolvedQuestions, (node) => ({
    type: "unresolved_question" as const,
    id: node.id,
    statement: node.statement,
  })),
];

export const citedSegments = (
  sections: readonly CompositionSection[],
  reference: DecisionEvidenceRef,
) =>
  pipe(
    sections,
    Array.flatMap((section) => section.textSegments),
    Array.filter((segment) =>
      Array.some(
        segment.evidence,
        (candidate) => evidenceRefKey(candidate) === evidenceRefKey(reference),
      ),
    ),
  );

export const expressedSegments = (
  sections: readonly CompositionSection[],
  reference: DecisionEvidenceRef,
  statement: string,
) =>
  Array.filter(citedSegments(sections, reference), (segment) =>
    substantiallyMatches(statement, segment.text),
  );

const TITLE_STOP_WORDS = HashSet.fromIterable([
  "a",
  "an",
  "and",
  "as",
  "at",
  "for",
  "in",
  "of",
  "on",
  "or",
  "the",
  "to",
  "with",
]);

export const usesSentenceCase = (title: string) => {
  const words = title.match(/[\p{L}\p{N}]+/gu) ?? [];
  const laterContentWords = pipe(
    words,
    Array.drop(1),
    Array.filter((word) => !HashSet.has(TITLE_STOP_WORDS, word.toLocaleLowerCase())),
    Array.filter((word) => word.toLocaleUpperCase() !== word),
  );

  return (
    laterContentWords.length === 0 ||
    !Array.every(laterContentWords, (word) => /^\p{Lu}/u.test(word))
  );
};

export const isAlternativesSection = (title: string) =>
  /\b(?:alternative|alternatives|option|options|rejected|superseded)\b/iu.test(title);

export const isMinutesStyle = (composition: DecisionComposition) => {
  const summary = segmentText(composition.summary);

  return /\b(?:we|the team)\s+(?:agreed|approved|decided|proposed|settled)\b/iu.test(summary);
};

export const summaryHasTargetDensity = (composition: DecisionComposition) => {
  const words = wordCount(segmentText(composition.summary));

  return words >= 35 && words <= 70;
};

const titleWords = (value: string) =>
  pipe(
    normalizeEvalText(value).match(/[\p{L}\p{N}]+/gu) ?? Array.empty<string>(),
    Array.filter((word) => word.length >= 3),
    HashSet.fromIterable,
  );

export const titleMatchesDecision = (decision: string, title: string) =>
  substantiallyMatches(decision, title) ||
  HashSet.size(HashSet.intersection(titleWords(decision), titleWords(title))) >= 3;
