import type { StoryGate } from "@reintersect/effect/schema";
import type { SpeakerCreditIssue } from "#stories/voice/types";
import type { StoryParagraph } from "#stories/write/contract";
import type { StoryEvidenceEntry } from "#stories/write/types";
import type { ProseViolation } from "#voice/check";
import type { SegmentSentence } from "./sentences.ts";
import { Array, Data, Option, pipe } from "effect";
import { STORY_PROSE } from "#stories/config";
import { speakerCreditIssues, speakerCreditMessage } from "#stories/voice/credits";
import { storyWordCount } from "#stories/write/simulate";
import { STORY_SECTION_MAX_WORDS } from "#stories/write/validate/budgets";
import { quoted } from "#stories/write/validate/problem";
import { proseFeedback, proseViolations } from "#voice/check";
import { scrubDashes } from "#voice/scrub";
import { sentenceSpans } from "./sentences.ts";

export const STORY_SEGMENT_MAX_WORDS = STORY_SECTION_MAX_WORDS;

export const STORY_SEGMENT_MAX_PARAGRAPHS = 3;

export const STORY_SEGMENT_PARAGRAPH_MAX_SENTENCES = 6;

export type SegmentHold =
  | "uncited"
  | "unknownCite"
  | "uncoveredCite"
  | "speakerCredit"
  | "sectionBudget";

export type SegmentVerdict = Data.TaggedEnum<{
  Accepted: { readonly voice: ReadonlyArray<ProseViolation> };
  Held: { readonly hold: SegmentHold; readonly detail?: string };
}>;

export const SegmentVerdict = Data.taggedEnum<SegmentVerdict>();

export interface JudgedSentence extends SegmentSentence {
  readonly verdict: SegmentVerdict;
}

export interface SegmentEvidence {
  readonly evidence: ReadonlyMap<string, StoryEvidenceEntry>;
  readonly covered: (gate: StoryGate | null) => boolean;
}

const HOLD_MESSAGES: Readonly<Record<SegmentHold, string>> = {
  uncited: "cites nothing. Give every sentence at least one evidence key from <evidence>.",
  unknownCite: "cites a key that isn't in <evidence>. Cite only listed keys.",
  uncoveredCite:
    "cites evidence that not everyone who reads this passage can see. Leave that evidence out.",
  speakerCredit:
    'credits a voice that is only a guess or has no name yet. Write "probably" with a guessed name, and never name a voice such as Voice 2.',
  sectionBudget: `goes past ${STORY_SEGMENT_MAX_WORDS} words. Keep the passage shorter.`,
};

const creditDetail = (issues: ReadonlyArray<SpeakerCreditIssue>) =>
  Array.join(Array.map(issues, speakerCreditMessage), " ");

export const holdMessage = (hold: SegmentHold) => HOLD_MESSAGES[hold];

export const citeHold = ({ evidence, covered }: SegmentEvidence, cites: ReadonlyArray<string>) => {
  const entries = Array.map(cites, (key) => Option.fromNullable(evidence.get(key)));

  if (!Array.isNonEmptyReadonlyArray(cites)) return Option.some<SegmentHold>("uncited");

  if (Array.some(entries, Option.isNone)) return Option.some<SegmentHold>("unknownCite");

  return Option.filter(Option.some<SegmentHold>("uncoveredCite"), () =>
    Array.some(Array.getSomes(entries), ({ gate }) => !covered(gate)),
  );
};

export const judgeSegment = (scope: SegmentEvidence, sentences: ReadonlyArray<SegmentSentence>) =>
  Array.mapAccum(sentences, 0, (words, sentence): readonly [number, JudgedSentence] => {
    const text = scrubDashes(sentence.text);
    const total = words + storyWordCount(text);
    const credits = speakerCreditIssues({ text, cites: sentence.cites, evidence: scope.evidence });
    const hold = pipe(
      citeHold(scope, sentence.cites),
      Option.orElse(() =>
        Option.filter(Option.some<SegmentHold>("speakerCredit"), () =>
          Array.isNonEmptyReadonlyArray(credits),
        ),
      ),
      Option.orElse(() =>
        Option.filter(
          Option.some<SegmentHold>("sectionBudget"),
          () => total > STORY_SEGMENT_MAX_WORDS,
        ),
      ),
    );

    return Option.match(hold, {
      onSome: (reason) =>
        [
          words,
          {
            ...sentence,
            text,
            verdict: SegmentVerdict.Held(
              reason === "speakerCredit"
                ? { hold: reason, detail: creditDetail(credits) }
                : { hold: reason },
            ),
          },
        ] as const,
      onNone: () =>
        [
          total,
          {
            ...sentence,
            text,
            verdict: SegmentVerdict.Accepted({ voice: proseViolations(text, STORY_PROSE) }),
          },
        ] as const,
    });
  })[1];

export const acceptedParagraphs = (judged: ReadonlyArray<JudgedSentence>) =>
  pipe(
    Array.filter(judged, ({ verdict }) => SegmentVerdict.$is("Accepted")(verdict)),
    Array.match({
      onEmpty: () => Array.empty<StoryParagraph>(),
      onNonEmpty: (accepted) =>
        Array.map(
          Array.groupWith(accepted, (left, right) => left.paragraph === right.paragraph),
          (group): StoryParagraph => ({
            sentences: Array.map(group, ({ text, cites }) => ({ text, cite: cites })),
          }),
        ),
    }),
  );

export const paragraphsText = (paragraphs: ReadonlyArray<StoryParagraph>) =>
  Array.join(
    Array.map(paragraphs, ({ sentences }) =>
      Array.join(
        Array.map(sentences, ({ text }) => text),
        " ",
      ),
    ),
    "\n",
  );

export const segmentProblems = (judged: ReadonlyArray<JudgedSentence>) =>
  Array.flatMap(judged, ({ text, verdict }) =>
    SegmentVerdict.$match(verdict, {
      Held: ({ hold, detail }) => [`${quoted(text)} ${detail ?? HOLD_MESSAGES[hold]}`],
      Accepted: ({ voice }) =>
        Array.isNonEmptyReadonlyArray(voice) ? [`${quoted(text)}: ${proseFeedback(voice)}`] : [],
    }),
  );

const asSentences = (paragraphs: ReadonlyArray<StoryParagraph>) =>
  Array.flatMap(paragraphs, ({ sentences }, paragraph) =>
    Array.map(
      sentences,
      ({ text, cite }): SegmentSentence => ({ start: 0, paragraph, text, cites: cite }),
    ),
  );

const shapeProblems = (paragraphs: ReadonlyArray<StoryParagraph>) => [
  ...(paragraphs.length < 1 || paragraphs.length > STORY_SEGMENT_MAX_PARAGRAPHS
    ? [`Write 1 to ${STORY_SEGMENT_MAX_PARAGRAPHS} paragraphs.`]
    : []),
  ...Array.flatMap(paragraphs, ({ sentences }, index) =>
    sentences.length < 1 || sentences.length > STORY_SEGMENT_PARAGRAPH_MAX_SENTENCES
      ? [`Paragraph ${index + 1} needs 1 to ${STORY_SEGMENT_PARAGRAPH_MAX_SENTENCES} sentences.`]
      : [],
  ),
  ...Array.filterMap(asSentences(paragraphs), ({ text }) =>
    Option.liftPredicate(
      `${quoted(text)} holds more than one sentence. Split it.`,
      () => sentenceSpans(text, { start: 0, end: text.length }).length > 1,
    ),
  ),
];

export const rewriteProblems = (
  scope: SegmentEvidence,
  paragraphs: ReadonlyArray<StoryParagraph>,
) => [
  ...shapeProblems(paragraphs),
  ...segmentProblems(judgeSegment(scope, asSentences(paragraphs))),
];

export const scrubbedParagraphs = (paragraphs: ReadonlyArray<StoryParagraph>) =>
  Array.map(
    paragraphs,
    ({ sentences }): StoryParagraph => ({
      sentences: Array.map(sentences, (sentence) => ({
        ...sentence,
        text: scrubDashes(sentence.text),
      })),
    }),
  );

export const segmentCites = (paragraphs: ReadonlyArray<StoryParagraph>) =>
  Array.dedupe(
    Array.flatMap(paragraphs, ({ sentences }) => Array.flatMap(sentences, ({ cite }) => cite)),
  );

export const segmentSentenceCount = (paragraphs: ReadonlyArray<StoryParagraph>) =>
  Array.reduce(paragraphs, 0, (total, { sentences }) => total + sentences.length);
