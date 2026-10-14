import { Array, HashSet, Option, String } from "effect";
import { LINE_MAX_LENGTH, TITLE_MAX_LENGTH } from "./cardTasks.ts";

export type CardTextViolation =
  | "empty"
  | "tooLong"
  | "multiline"
  | "trailingPeriod"
  | "titleCase"
  | "dash"
  | "quoted"
  | "restatesTitle";

export const LINE_TITLE_OVERLAP_MAX = 0.5;

export const LINE_TITLE_SHARED_WORDS_MIN = 2;

export const LINE_MIRRORED_OPENING_WORDS = 2;

const SMALL_WORDS = new Set(
  String.split("a an and as at but by for from in is of on or the to vs via with", " "),
);

const DASHES = /[–—]/;

const WRAPPING_QUOTES = /^["'“‘`].*["'”’`]$/s;

const lettersOf = (text: string) =>
  Array.filter(
    Array.map(text.split(/\s+/), (word) => word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")),
    (word) => /^\p{L}/u.test(word),
  );

const startsUpper = (word: string) => /^\p{Lu}/u.test(word);

const isAcronym = (word: string) => word.length > 1 && word === word.toUpperCase();

export const isTitleCase = (text: string) => {
  const words = Array.take(lettersOf(text), 12);
  const rest = Array.filter(Array.drop(words, 1), (word) => !SMALL_WORDS.has(word.toLowerCase()));

  return (
    Option.exists(Array.head(words), startsUpper) &&
    rest.length >= 2 &&
    Array.every(rest, startsUpper) &&
    Array.filter(rest, (word) => !isAcronym(word)).length >= 2
  );
};

const flag = (violation: CardTextViolation, broken: boolean) =>
  broken ? Option.some(violation) : Option.none();

const shapeViolations = (text: string, maxLength: number) => {
  const trimmed = text.trim();

  return [
    flag("empty", trimmed === ""),
    flag("tooLong", Array.fromIterable(trimmed).length > maxLength),
    flag("multiline", /\r|\n/.test(trimmed)),
    flag("trailingPeriod", trimmed.endsWith(".") && !trimmed.endsWith("...")),
    flag("dash", DASHES.test(trimmed)),
    flag("quoted", WRAPPING_QUOTES.test(trimmed) && trimmed.length > 1),
  ];
};

export const cardTitleViolations = (title: string) =>
  Array.getSomes([
    ...shapeViolations(title, TITLE_MAX_LENGTH),
    flag("titleCase", isTitleCase(title)),
  ]);

const FUNCTION_WORDS = new Set(
  String.split(
    "a an and as at but by for from in is of on or the to vs via with are be been being was were it this that these those we our you your they their he she his her him i me my us them will would can could should has have had do does did not so than then there here what who when where why how all any some just still now about into over after before up out",
    " ",
  ),
);

const stemOf = (word: string) =>
  word.length > 3 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word;

const contentWords = (text: string) => {
  const words = String.split(text.toLowerCase().replace(/['’]s\b/gu, ""), /[^\p{L}\p{N}]+/u);

  return Array.dedupe(
    Array.filterMap(words, (word) =>
      Option.map(
        Option.liftPredicate(word, (raw) => raw !== "" && !FUNCTION_WORDS.has(raw)),
        stemOf,
      ),
    ),
  );
};

const overlapOf = (line: string, title: string) => {
  const titleWords = contentWords(title);
  const lineWords = HashSet.fromIterable(contentWords(line));
  const shared = Array.filter(titleWords, (word) => HashSet.has(lineWords, word)).length;

  return { shared, ratio: titleWords.length === 0 ? 0 : shared / titleWords.length };
};

export const titleOverlap = (line: string, title: string) => overlapOf(line, title).ratio;

const mirrorsOpening = (line: string, title: string) => {
  const titleOpening = Array.take(contentWords(title), LINE_MIRRORED_OPENING_WORDS);
  const lineOpening = Array.take(contentWords(line), LINE_MIRRORED_OPENING_WORDS);

  return (
    titleOpening.length === LINE_MIRRORED_OPENING_WORDS &&
    Array.getEquivalence(String.Equivalence)(titleOpening, lineOpening)
  );
};

export const restatesTitle = (line: string, title: string) => {
  const { shared, ratio } = overlapOf(line, title);

  return (
    (shared >= LINE_TITLE_SHARED_WORDS_MIN && ratio >= LINE_TITLE_OVERLAP_MAX) ||
    mirrorsOpening(line, title)
  );
};

export const cardLineViolations = (line: string, title = "") =>
  Array.getSomes([
    ...shapeViolations(line, LINE_MAX_LENGTH),
    flag("restatesTitle", restatesTitle(line, title)),
  ]);
