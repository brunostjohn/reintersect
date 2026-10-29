import type { StoryOp, StorySentence } from "#stories/write/contract";
import type { StoryOpAt, StoryPassContext } from "#stories/write/types";
import { Array, HashSet, Option } from "effect";
import { storyWords } from "#stories/write/simulate";
import { opProblem, quoted } from "./problem.ts";

type SetStatus = Extract<StoryOp, { readonly kind: "SetStatus" }>;

const FILLER =
  /\b(?:under discussion|being discussed|still discussing|ongoing|in progress|remains?|continues? to be)\b/i;

const PHASE_WORDS = HashSet.fromIterable([
  "discuss",
  "discussed",
  "discusses",
  "discussing",
  "discussion",
  "discussions",
  "wait",
  "waiting",
  "waits",
  "doing",
  "done",
  "finished",
  "complete",
  "completed",
  "underway",
  "under",
  "way",
  "progress",
  "quiet",
  "status",
  "open",
  "active",
]);

const PLAIN_WORDS = HashSet.fromIterable([
  "a",
  "an",
  "and",
  "are",
  "around",
  "as",
  "at",
  "be",
  "been",
  "being",
  "by",
  "for",
  "from",
  "has",
  "have",
  "in",
  "is",
  "it",
  "its",
  "of",
  "on",
  "or",
  "still",
  "the",
  "their",
  "this",
  "to",
  "was",
  "were",
  "with",
  "work",
  "team",
  "people",
  "things",
  "story",
]);

const addsNothing = (text: string, title: string) => {
  const titleWords = HashSet.fromIterable(storyWords(title));

  return Array.every(
    storyWords(text),
    (word) =>
      HashSet.has(titleWords, word) ||
      HashSet.has(PHASE_WORDS, word) ||
      HashSet.has(PLAIN_WORDS, word),
  );
};

export const whereStandsSaysNothing = (ctx: StoryPassContext, whereStands: StorySentence) =>
  FILLER.test(whereStands.text) || addsNothing(whereStands.text, ctx.title.title);

const setStatusOf = (op: StoryOp) =>
  Option.liftPredicate(op, (each): each is SetStatus => each.kind === "SetStatus");

const emptyLine = (ctx: StoryPassContext, op: StoryOp) =>
  Option.flatMap(setStatusOf(op), (status) =>
    Option.map(
      Option.filter(Option.fromNullable(status.whereStands), (line) =>
        whereStandsSaysNothing(ctx, line),
      ),
      (line) => ({ status, line }),
    ),
  );

export const whereStandsProblems = (ctx: StoryPassContext, ops: ReadonlyArray<StoryOpAt>) =>
  Array.filterMap(ops, (at) =>
    Option.map(emptyLine(ctx, at.op), ({ line }) =>
      opProblem({
        kind: "whereStands",
        at,
        message: `${quoted(line.text)} repeats what the row already shows or says something like "under discussion". Give the latest concrete development, who it waits on and for what, the open question or the number or date that matters, or set whereStands to null.`,
      }),
    ),
  );

export const withoutEmptyWhereStands = (ctx: StoryPassContext, at: StoryOpAt) =>
  Option.match(emptyLine(ctx, at.op), {
    onNone: () => at,
    onSome: ({ status }) => ({ ...at, op: { ...status, whereStands: null } }),
  });
