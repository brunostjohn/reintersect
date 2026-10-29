import { Array, HashSet, pipe, String } from "effect";
import { sentenceSpans } from "./sentences.ts";

const NUMBER = /\d+(?:[.,:]\d+)*/g;

const WORD = /[\p{L}\p{N}][\p{L}\p{N}'-]*/gu;

const CAPITALIZED = /^\p{Lu}/u;

const DATE_WORDS = HashSet.fromIterable([
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
  "jan",
  "feb",
  "mar",
  "apr",
  "jun",
  "jul",
  "aug",
  "sep",
  "sept",
  "oct",
  "nov",
  "dec",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
  "today",
  "tonight",
  "tomorrow",
  "yesterday",
]);

const SELF_REFERENCE = "I";

interface PlacedWord {
  readonly word: string;
  readonly opensSentence: boolean;
}

const placedWords = (text: string) => {
  const opens = HashSet.fromIterable(
    Array.map(sentenceSpans(text, { start: 0, end: text.length }), ({ start }) => start),
  );

  return Array.map(
    Array.fromIterable(text.matchAll(WORD)),
    (match): PlacedWord => ({ word: match[0], opensSentence: HashSet.has(opens, match.index) }),
  );
};

const lowerWords = (text: string) =>
  HashSet.fromIterable(Array.map(placedWords(text), ({ word }) => String.toLowerCase(word)));

const numbers = (text: string) =>
  Array.map(Array.fromIterable(text.matchAll(NUMBER)), ([number]) => number);

const dateWords = (text: string) =>
  Array.filter(
    Array.map(placedWords(text), ({ word }) => String.toLowerCase(word)),
    (word) => HashSet.has(DATE_WORDS, word),
  );

const properNouns = (text: string) =>
  Array.map(
    Array.filter(
      placedWords(text),
      ({ word, opensSentence }) =>
        CAPITALIZED.test(word) &&
        !opensSentence &&
        word !== SELF_REFERENCE &&
        !HashSet.has(DATE_WORDS, String.toLowerCase(word)),
    ),
    ({ word }) => word,
  );

export interface NewFactsOptions {
  readonly original: string;
  readonly rewritten: string;
  readonly allowed: string;
}

export const newFacts = ({ original, rewritten, allowed }: NewFactsOptions) => {
  const known = `${original}\n${allowed}`;
  const knownNumbers = HashSet.fromIterable(numbers(known));
  const knownWords = lowerWords(known);

  return pipe(
    [
      ...Array.filter(numbers(rewritten), (number) => !HashSet.has(knownNumbers, number)),
      ...Array.filter(dateWords(rewritten), (word) => !HashSet.has(knownWords, word)),
      ...Array.filter(
        properNouns(rewritten),
        (word) => !HashSet.has(knownWords, String.toLowerCase(word)),
      ),
    ],
    Array.dedupe,
  );
};
