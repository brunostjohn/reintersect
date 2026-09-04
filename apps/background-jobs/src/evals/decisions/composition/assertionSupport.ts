import type {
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

export const compositionAssertion = (
  code: CompositionAssertionCode,
  severity: CompositionAssertionSeverity,
  label: string,
  passed: boolean,
): CompositionAssertion => ({ code, label, passed, severity });

export const evidenceRefKey = (reference: DecisionEvidenceRef) =>
  `${reference.type}:${reference.id}`;

const segmentText = (segments: readonly DecisionCompositionSegment[]) =>
  pipe(
    segments,
    Array.map((segment) => (segment.type === "text" ? segment.text : segment.type)),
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
