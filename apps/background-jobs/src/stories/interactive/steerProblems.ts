import type { SegmentEvidence } from "./segmentText.ts";
import type { StorySteerMode, StorySteerRewrite } from "./steerPrompt.ts";
import type { SteerPassage } from "./steerText.ts";
import { Array, Equivalence, Option } from "effect";
import { STORY_PROSE } from "#stories/config";
import { speakerCreditIssues, speakerCreditMessage } from "#stories/voice/credits";
import { markerLabels, markerToken, withoutMarkers } from "#stories/write/markedText";
import { quoted } from "#stories/write/validate/problem";
import { proseFeedback, proseViolations } from "#voice/check";
import { scrubDashes } from "#voice/scrub";
import { citeHold, holdMessage } from "./segmentText.ts";
import { sentenceSpans } from "./sentences.ts";
import { STORY_STEER_MAX_SENTENCES } from "./steerPrompt.ts";
import { newFacts } from "./styleGuard.ts";

export interface SteerProblemsOptions {
  readonly scope: SegmentEvidence;
  readonly mode: StorySteerMode;
  readonly passage: SteerPassage;
  readonly instruction: string;
}

const sameLabels = Array.getEquivalence(Equivalence.number);

const sentenceCount = (text: string) => sentenceSpans(text, { start: 0, end: text.length }).length;

const markerProblems = (rewritten: string, expected: ReadonlyArray<number>) =>
  sameLabels(markerLabels(rewritten), expected)
    ? []
    : [
        Array.match(expected, {
          onEmpty: () => "Leave out every marker, because the passage has none.",
          onNonEmpty: (labels) =>
            `Keep ${Array.join(Array.map(labels, markerToken), ", ")} in your sentences, each exactly once and in this order, and write no other marker.`,
        }),
      ];

const voiceProblems = (text: string) =>
  Array.match(proseViolations(scrubDashes(withoutMarkers(text)), STORY_PROSE), {
    onEmpty: () => Array.empty<string>(),
    onNonEmpty: (violations) => [`${quoted(text)}: ${proseFeedback(violations)}`],
  });

export const steerProblems =
  ({ scope, mode, passage, instruction }: SteerProblemsOptions) =>
  ({ sentences, changed, note }: StorySteerRewrite) => {
    if (!changed) return [];

    const rewritten = Array.join(
      Array.map(sentences, ({ text }) => text),
      " ",
    );
    const added =
      mode === "style"
        ? newFacts({
            original: passage.ownText,
            rewritten: withoutMarkers(rewritten),
            allowed: instruction,
          })
        : [];

    return [
      ...markerProblems(
        rewritten,
        Array.map(passage.markers, ({ label }) => label),
      ),
      ...(sentences.length < 1 || sentences.length > STORY_STEER_MAX_SENTENCES
        ? [`Write 1 to ${STORY_STEER_MAX_SENTENCES} sentences.`]
        : []),
      ...Array.flatMap(sentences, ({ text, cite }) => [
        ...(sentenceCount(withoutMarkers(text)) > 1
          ? [`${quoted(text)} holds more than one sentence. Split it.`]
          : []),
        ...Option.match(
          Option.filter(citeHold(scope, cite), (hold) => mode === "cited" || hold !== "uncited"),
          {
            onNone: () => [],
            onSome: (hold) => [`${quoted(text)} ${holdMessage(hold)}`],
          },
        ),
        ...(mode === "cited"
          ? Array.map(
              speakerCreditIssues({ text, cites: cite, evidence: scope.evidence }),
              (issue) => `${quoted(text)} ${speakerCreditMessage(issue)}`,
            )
          : []),
        ...voiceProblems(text),
      ]),
      ...Array.match(added, {
        onEmpty: () => [],
        onNonEmpty: (facts) => [
          `The rewrite adds ${Array.join(Array.map(facts, quoted), ", ")}, which the passage and the request don't have. Keep to the passage's facts.`,
        ],
      }),
      ...Option.match(Option.fromNullable(note), { onNone: () => [], onSome: voiceProblems }),
    ];
  };
