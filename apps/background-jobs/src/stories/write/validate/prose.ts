import type { StoryOpAt, StoryPassContext } from "#stories/write/types";
import { Array, RegExp as EffectRegExp, Option, Order, String } from "effect";
import { storyOpSentences } from "#stories/write/ops";
import { storyWords } from "#stories/write/simulate";
import { opProblem, quoted } from "./problem.ts";

export const STORY_TITLE_LIST_MIN_TITLES = 4;

export const STORY_TITLE_LIST_MAX_FRAMING_WORDS = 6;

const LIST_GLUE = ["and", "or", "plus", "also", "the", "a", "an"];

const phrasePattern = (title: string) =>
  new RegExp(`(?<![\\p{L}\\p{N}])${EffectRegExp.escape(title)}(?![\\p{L}\\p{N}])`, "giu");

const byLongestFirst = Order.reverse(Order.mapInput(Order.number, (title: string) => title.length));

const isTitleList = (text: string, titles: ReadonlyArray<string>) => {
  const named = Array.filter(titles, (title) => phrasePattern(title).test(text));
  const framing = Array.filter(
    storyWords(
      Array.reduce(named, text, (remaining, title) => remaining.replace(phrasePattern(title), " ")),
    ),
    (word) => !Array.contains(LIST_GLUE, word),
  );

  return (
    named.length >= STORY_TITLE_LIST_MIN_TITLES &&
    framing.length <= STORY_TITLE_LIST_MAX_FRAMING_WORDS
  );
};

export const proseProblems = (ctx: StoryPassContext, ops: ReadonlyArray<StoryOpAt>) => {
  const titles = Array.sort(
    Array.dedupe(
      Array.filter(
        Array.map(ctx.sourceTitles, (title) => title.trim().toLowerCase()),
        String.isNonEmpty,
      ),
    ),
    byLongestFirst,
  );

  return Array.flatMap(ops, (at) =>
    Array.filterMap(storyOpSentences(at.op), ({ text }) =>
      Option.liftPredicate(
        opProblem({
          kind: "titleList",
          at,
          message: `${quoted(text)} only lists conversation titles, and the live blocks show these. Say what happened across them instead.`,
        }),
        () => isTitleList(text, titles),
      ),
    ),
  );
};
