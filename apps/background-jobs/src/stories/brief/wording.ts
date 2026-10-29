import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryBriefWording } from "./types.ts";
import { Array, HashSet, Option } from "effect";
import { contentTokens } from "#memory/contentTokens";

const STORY_BRIEF_WORDING_SPAN = 4;

const EDGE_MARKS = /^[^\p{L}\p{N}$€£¥]+|[^\p{L}\p{N}%]+$/gu;

const POSSESSIVE = /['’]s$/iu;

const SENTENCE_END = /[.!?]["'’”)\]]*$/u;

const AMOUNT = /^[$€£¥]?\d[\d,.]*(?:%|[a-z]{1,3})?$/iu;

const MARKED_AMOUNT = /^[$€£¥]|\d(?:%|[a-z]{1,3})$/iu;

const NON_DIGITS = /\D/gu;

const LETTER = /\p{L}/u;

const DIGIT = /\d/u;

const CAPITALISED = /^\p{Lu}\p{L}/u;

interface WordingToken {
  readonly form: string;
  readonly detail: boolean;
}

export const wordingGrams = (text: string) =>
  HashSet.fromIterable(
    Array.map(Array.window(contentTokens(text), STORY_BRIEF_WORDING_SPAN), (gram) =>
      Array.join(gram, " "),
    ),
  );

const digitsOf = (token: string) => token.replace(NON_DIGITS, "");

const isAmount = (token: string) =>
  AMOUNT.test(token) && (digitsOf(token).length >= 2 || MARKED_AMOUNT.test(token));

const formOf = (token: string) =>
  isAmount(token) && digitsOf(token).length >= 2 ? digitsOf(token) : token.toLowerCase();

const wordingTokens = (text: string) => {
  const raw = Array.filter(text.split(/\s+/u), (token) => token !== "");

  return Array.filterMap(raw, (token, index) => {
    const cleaned = token.replace(EDGE_MARKS, "").replace(POSSESSIVE, "");
    const initial =
      index === 0 ||
      Option.exists(Array.get(raw, index - 1), (previous) => SENTENCE_END.test(previous));

    return Option.liftPredicate(
      {
        form: formOf(cleaned),
        detail:
          isAmount(cleaned) ||
          (LETTER.test(cleaned) && DIGIT.test(cleaned)) ||
          (!initial && CAPITALISED.test(cleaned)),
      } satisfies WordingToken,
      () => cleaned !== "",
    );
  });
};

const formsOf = (tokens: ReadonlyArray<WordingToken>) =>
  HashSet.fromIterable(Array.map(tokens, ({ form }) => form));

const detailsOf = (tokens: ReadonlyArray<WordingToken>) =>
  HashSet.fromIterable(
    Array.filterMap(tokens, ({ form, detail }) => Option.liftPredicate(form, () => detail)),
  );

export interface GatedText {
  readonly handle: string;
  readonly gates: ReadonlyArray<StoryGate>;
  readonly text: string;
}

export interface DistinctWordingOptions {
  readonly gated: ReadonlyArray<GatedText>;
  readonly open: ReadonlyArray<string>;
}

export const distinctWording = ({ gated, open }: DistinctWordingOptions) => {
  const sharedGrams = HashSet.fromIterable(
    Array.flatMap(open, (text) => Array.fromIterable(wordingGrams(text))),
  );
  const sharedWords = formsOf(Array.flatMap(open, wordingTokens));

  return Array.filterMap(gated, ({ handle, gates, text }) => {
    const tokens = wordingTokens(text);
    const words = HashSet.difference(formsOf(tokens), sharedWords);

    return Option.liftPredicate(
      {
        handle,
        gates,
        grams: HashSet.difference(wordingGrams(text), sharedGrams),
        words,
        details: HashSet.intersection(detailsOf(tokens), words),
      } satisfies StoryBriefWording,
      ({ grams }) =>
        Array.isNonEmptyReadonlyArray(gates) &&
        (HashSet.size(grams) > 0 || HashSet.size(words) > 0),
    );
  });
};

export const wordingReusedIn = (wording: ReadonlyArray<StoryBriefWording>, text: string) => {
  const grams = wordingGrams(text);
  const tokens = wordingTokens(text);
  const words = formsOf(tokens);
  const details = detailsOf(tokens);

  return Array.filter(
    wording,
    (entry) =>
      HashSet.some(entry.grams, (gram) => HashSet.has(grams, gram)) ||
      HashSet.some(details, (form) => HashSet.has(entry.words, form)) ||
      HashSet.some(entry.details, (form) => HashSet.has(words, form)),
  );
};
