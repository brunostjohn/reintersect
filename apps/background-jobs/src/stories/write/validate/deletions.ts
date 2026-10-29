import type { StoryOpAt, StoryPassContext } from "#stories/write/types";
import { Array, DateTime, HashSet, Option } from "effect";
import { storyOpSentences } from "#stories/write/ops";
import { storyWords } from "#stories/write/simulate";
import { isoMinute, opProblem, quoted } from "./problem.ts";

export const STORY_DELETION_MAX_SIMILARITY = 0.7;

export const STORY_DELETION_SHINGLE_WORDS = 2;

const wordShingles = (text: string) => {
  const words = storyWords(text);

  return HashSet.fromIterable(
    words.length < STORY_DELETION_SHINGLE_WORDS
      ? words
      : Array.map(Array.range(0, words.length - STORY_DELETION_SHINGLE_WORDS), (start) =>
          words.slice(start, start + STORY_DELETION_SHINGLE_WORDS).join(" "),
        ),
  );
};

const shingleSimilarity = (left: HashSet.HashSet<string>, right: HashSet.HashSet<string>) => {
  const union = HashSet.size(HashSet.union(left, right));

  return union === 0 ? 0 : HashSet.size(HashSet.intersection(left, right)) / union;
};

export const deletionProblems = (ctx: StoryPassContext, ops: ReadonlyArray<StoryOpAt>) => {
  const deleted = Array.map(ctx.deletedSentences, (sentence) => ({
    ...sentence,
    shingles: wordShingles(sentence.text),
  }));

  return Array.flatMap(ops, (at) =>
    Array.filterMap(storyOpSentences(at.op), ({ text, cite }) => {
      const shingles = wordShingles(text);
      const citesNewerThan = (deletedAt: DateTime.Utc) =>
        Array.some(cite, (key) =>
          Option.exists(Option.fromNullable(ctx.evidence.get(key)), (entry) =>
            DateTime.greaterThan(entry.at, deletedAt),
          ),
        );

      return Option.map(
        Array.findFirst(
          deleted,
          (sentence) =>
            shingleSimilarity(shingles, sentence.shingles) > STORY_DELETION_MAX_SIMILARITY &&
            !citesNewerThan(sentence.at),
        ),
        (sentence) =>
          opProblem({
            kind: "resurrectsDeletion",
            at,
            message: `${quoted(text)} repeats a sentence a person deleted at ${isoMinute(sentence.at)}. Leave it out unless evidence newer than the deletion supports it, and cite that evidence.`,
          }),
      );
    }),
  );
};
