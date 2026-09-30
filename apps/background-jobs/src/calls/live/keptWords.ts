import { Array, HashSet, Option, pipe, Record } from "effect";
import { withoutCommitmentOwner } from "./echoCopy";

const CURLY_APOSTROPHE = /[\u2018\u2019]/gu;

const WORD = /[\p{L}\p{N}]+/gu;

const DIGITS = /^\p{N}+$/u;

const PROMISER_PREFIX = /^[^\n]{1,120}? will /u;

const DOUBLED_ENDING = /([^aeiouls])\1$/u;

const STOPWORDS = HashSet.fromIterable([
  "a",
  "about",
  "actually",
  "all",
  "already",
  "also",
  "am",
  "an",
  "and",
  "any",
  "are",
  "as",
  "at",
  "back",
  "be",
  "been",
  "both",
  "but",
  "by",
  "can",
  "could",
  "did",
  "do",
  "does",
  "each",
  "earlier",
  "for",
  "from",
  "friday",
  "has",
  "had",
  "have",
  "he",
  "her",
  "here",
  "him",
  "his",
  "i",
  "in",
  "into",
  "is",
  "it",
  "its",
  "just",
  "last",
  "ll",
  "may",
  "me",
  "might",
  "monday",
  "morning",
  "my",
  "now",
  "of",
  "off",
  "ok",
  "okay",
  "on",
  "or",
  "our",
  "out",
  "over",
  "re",
  "saturday",
  "she",
  "should",
  "so",
  "some",
  "sunday",
  "that",
  "the",
  "their",
  "them",
  "then",
  "there",
  "these",
  "they",
  "this",
  "those",
  "thursday",
  "to",
  "today",
  "tomorrow",
  "too",
  "tuesday",
  "up",
  "us",
  "ve",
  "very",
  "via",
  "was",
  "we",
  "wednesday",
  "week",
  "were",
  "will",
  "with",
  "would",
  "yeah",
  "yes",
  "yesterday",
  "you",
  "your",
]);

const IRREGULAR_FORMS: Record.ReadonlyRecord<string, string> = {
  did: "do",
  doing: "do",
  done: "do",
  sent: "send",
};

const KEPT_VERBS = HashSet.make("book", "do", "merg", "post", "send", "shar", "ship");

const undoubled = (stem: string) => (stem.length > 3 ? stem.replace(DOUBLED_ENDING, "$1") : stem);

const withoutSuffix = (word: string) => {
  if (word.length > 5 && word.endsWith("ing")) return undoubled(word.slice(0, -3));
  if (word.length > 4 && word.endsWith("ed")) return undoubled(word.slice(0, -2));
  if (word.length > 4 && word.endsWith("es")) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);

  return word;
};

const withoutFinalE = (word: string) =>
  word.length > 3 && word.endsWith("e") ? word.slice(0, -1) : word;

export const stemWord = (word: string) =>
  pipe(
    Record.get(IRREGULAR_FORMS, word),
    Option.getOrElse(() => withoutFinalE(withoutSuffix(word))),
  );

export const contentWords = (text: string) =>
  pipe(
    Array.fromIterable(text.replace(CURLY_APOSTROPHE, "'").toLowerCase().matchAll(WORD)),
    Array.map(([word]) => word),
    Array.filter((word) => (word.length > 1 || DIGITS.test(word)) && !HashSet.has(STOPWORDS, word)),
    Array.map(stemWord),
    Array.filter((word) => !HashSet.has(KEPT_VERBS, word)),
    HashSet.fromIterable,
  );

export const promiseDeed = (text: string) => {
  const unowned = withoutCommitmentOwner(text);

  return unowned === text.trim() ? unowned.replace(PROMISER_PREFIX, "") : unowned;
};

export const counterpartKeptOverlap = (promise: string, spoken: string) => {
  const deed = promiseDeed(promise);
  const owned = promise.trim();
  const promiser = contentWords(owned.slice(0, owned.length - deed.length));
  const promised = HashSet.difference(contentWords(deed), promiser);
  const heard = HashSet.difference(contentWords(spoken), promiser);
  const shared = HashSet.size(HashSet.intersection(promised, heard));
  const smaller = Math.min(HashSet.size(promised), HashSet.size(heard));

  return { coefficient: smaller === 0 ? 0 : shared / smaller, shared };
};
