import type { HomeBriefModelOutput } from "#home/briefPrompt";
import type { BriefEvent } from "#home/types";
import type { HomeBriefEvalFixture } from "./fixture";
import { HOME_BRIEF_MAX_SENTENCES, HOME_BRIEF_MIN_SENTENCES } from "@reintersect/effect/schema";
import { Array, Number, Option, String } from "effect";
import { citedSentences } from "#home/generateBrief";
import { proseViolations } from "#voice/check";

export const HOME_BRIEF_SENTENCE_MAX_WORDS = 30;

const SHORTENED_NAME = /\bRei\b/;

const EXCLAMATION = /!/;

const wordCount = (text: string) => Array.filter(text.split(/\s+/), String.isNonEmpty).length;

const voiceViolations = (text: string) => [
  ...proseViolations(text, { emojiCap: 0 }),
  ...(SHORTENED_NAME.test(text) ? ["shortenedName" as const] : []),
  ...(EXCLAMATION.test(text) ? ["exclamation" as const] : []),
];

export interface ScoreHomeBriefOptions {
  readonly fixture: HomeBriefEvalFixture;
  readonly events: ReadonlyArray<BriefEvent>;
  readonly output: HomeBriefModelOutput;
}

export const scoreHomeBrief = ({ fixture, events, output }: ScoreHomeBriefOptions) => {
  const sentences = citedSentences(output, events);
  const texts = Array.map(sentences, ({ text }) => String.toLowerCase(text));
  const citedStoryIds = Array.dedupe(
    Array.flatMap(sentences, ({ citations }) =>
      Array.filterMap(citations, ({ kind, id }) =>
        Option.liftPredicate(id, () => kind === "story"),
      ),
    ),
  );
  const inputStoryIds = Array.filterMap(events, (event) =>
    event._tag === "story" ? Option.some(event.storyId) : Option.none(),
  );
  const namedInText = (storyId: string) =>
    Option.exists(
      Array.findFirst(fixture.stories, ({ id }) => id === storyId),
      ({ title }) =>
        String.isNonEmpty(title.trim()) &&
        Array.some(texts, (text) => text.includes(String.toLowerCase(title.trim()))),
    );
  const minimum = Math.min(HOME_BRIEF_MIN_SENTENCES, events.length);
  const voice = Array.filterMap(sentences, ({ text }) =>
    Option.map(
      Option.liftPredicate(voiceViolations(text), Array.isNonEmptyReadonlyArray),
      (violations) => ({
        text,
        violations,
      }),
    ),
  );
  const stories = {
    expected: fixture.expected.cited.length,
    cited: Array.intersection(fixture.expected.cited, citedStoryIds).length,
    missing: Array.difference(fixture.expected.cited, citedStoryIds),
    outsideInput: Array.difference(citedStoryIds, inputStoryIds),
    absentShown: Array.filter(
      fixture.expected.absent,
      (storyId) => Array.contains(citedStoryIds, storyId) || namedInText(storyId),
    ),
  };
  const budget = {
    withinCount: sentences.length >= minimum && sentences.length <= HOME_BRIEF_MAX_SENTENCES,
    overWords: Array.filter(
      sentences,
      ({ text }) => wordCount(text) > HOME_BRIEF_SENTENCE_MAX_WORDS,
    ).length,
  };

  return {
    sentences: sentences.length,
    dropped: Math.min(output.sentences.length, HOME_BRIEF_MAX_SENTENCES) - sentences.length,
    stories,
    budget,
    voice,
    passed:
      Array.isEmptyReadonlyArray(stories.missing) &&
      Array.isEmptyReadonlyArray(stories.outsideInput) &&
      Array.isEmptyReadonlyArray(stories.absentShown) &&
      budget.withinCount &&
      budget.overWords === 0 &&
      Array.isEmptyReadonlyArray(voice),
  };
};

export type HomeBriefScore = ReturnType<typeof scoreHomeBrief>;

const share = (part: number, whole: number) => (whole === 0 ? null : part / whole);

export const aggregateHomeBriefScores = (scores: ReadonlyArray<HomeBriefScore>) => ({
  scored: scores.length,
  passed: Array.filter(scores, ({ passed }) => passed).length,
  storyCiteRate: share(
    Number.sumAll(Array.map(scores, ({ stories }) => stories.cited)),
    Number.sumAll(Array.map(scores, ({ stories }) => stories.expected)),
  ),
  absentShownBriefs: Array.filter(scores, ({ stories }) =>
    Array.isNonEmptyReadonlyArray(stories.absentShown),
  ).length,
  outsideInputBriefs: Array.filter(scores, ({ stories }) =>
    Array.isNonEmptyReadonlyArray(stories.outsideInput),
  ).length,
  sentenceCountMisses: Array.filter(scores, ({ budget }) => !budget.withinCount).length,
  overWordSentences: Number.sumAll(Array.map(scores, ({ budget }) => budget.overWords)),
  voiceDirtySentences: Number.sumAll(Array.map(scores, ({ voice }) => voice.length)),
  droppedSentences: Number.sumAll(Array.map(scores, ({ dropped }) => dropped)),
});
