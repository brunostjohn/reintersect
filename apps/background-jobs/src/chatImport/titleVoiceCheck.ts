import type { TitleViolation, TitleVoiceInput } from "#chatImport/types";
import { Array, Option, pipe, String } from "effect";
import { PROMOTED_TITLE_MAX_LENGTH, TITLE_VOICE_ECHO_COVERAGE } from "#chatImport/constants";
import { containsWord } from "#voice/check";
import { AI_WORDS, CONTRASTS, DASH_FORMS, EMOJI_PATTERN } from "#voice/rules";

const WORDS = new Intl.Segmenter("en", { granularity: "word" });

const SENTENCES = new Intl.Segmenter("en", { granularity: "sentence" });

const QUOTES = new Set(['"', "'", "`", "“", "”", "‘", "’", "«", "»"]);

const LABEL_PREFIX = /^(?:title|subject)\s*:\s*/i;

const TRAILING_JOINERS = /[\s,;:–—-]+$/;

const STAGED_COLON = /^[^:]{1,40}:\s+\S/;

const TITLE_CASE_SMALL_WORDS = new Set([
  "a",
  "an",
  "and",
  "as",
  "at",
  "but",
  "by",
  "for",
  "from",
  "in",
  "is",
  "of",
  "on",
  "or",
  "the",
  "to",
  "vs",
  "via",
  "with",
]);

const isQuote = (character: string | undefined) => character !== undefined && QUOTES.has(character);

const stripWrappingQuotes = (text: string): string =>
  text.length >= 2 && isQuote(text[0]) && isQuote(text.at(-1))
    ? stripWrappingQuotes(text.slice(1, -1).trim())
    : text;

const cutAtWord = (text: string) => {
  if (text.length <= PROMOTED_TITLE_MAX_LENGTH) return text;

  const cut = pipe(
    Array.fromIterable(WORDS.segment(text)),
    Array.filter(({ isWordLike }) => isWordLike === true),
    Array.map(({ index, segment }) => index + segment.length),
    Array.filter((end) => end <= PROMOTED_TITLE_MAX_LENGTH),
    Array.last,
    Option.getOrElse(() => PROMOTED_TITLE_MAX_LENGTH),
  );

  return text.slice(0, cut).replace(TRAILING_JOINERS, "");
};

export const normalizeVoiceTitle = (raw: string) =>
  pipe(
    raw.split(/\r?\n/),
    Array.map(String.trim),
    Array.findFirst(String.isNonEmpty),
    Option.map((line) =>
      cutAtWord(stripWrappingQuotes(line.replace(/\s+/g, " ").replace(LABEL_PREFIX, "").trim())),
    ),
    Option.getOrElse(() => ""),
  );

const letterWords = (text: string) =>
  pipe(
    text.split(/\s+/),
    Array.map((word) => word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")),
    Array.filter((word) => /^\p{L}/u.test(word)),
  );

const startsUpper = (word: string) => /^\p{Lu}/u.test(word);

const isAcronym = (word: string) => word.length > 1 && word === word.toUpperCase();

export const isTitleCase = (text: string) => {
  const words = Array.take(letterWords(text), 12);
  const rest = Array.filter(
    words.slice(1),
    (word) => !TITLE_CASE_SMALL_WORDS.has(word.toLowerCase()),
  );

  return (
    Option.exists(Array.head(words), startsUpper) &&
    rest.length >= 2 &&
    Array.every(rest, startsUpper) &&
    Array.filter(rest, (word) => !isAcronym(word)).length >= 2
  );
};

const firstCasedLetter = (text: string) =>
  Array.findFirst(
    Array.fromIterable(text),
    (character) => character !== character.toUpperCase() || character !== character.toLowerCase(),
  );

export const writesLowercase = (texts: ReadonlyArray<string>) => {
  const starts = Array.filterMap(texts, firstCasedLetter);
  const lower = Array.filter(starts, (character) => character === character.toLowerCase());

  return starts.length > 0 && lower.length * 3 >= starts.length * 2;
};

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const capitalisedByAuthor = (authorText: string, word: string) =>
  new RegExp(`(?:^|[^\\p{L}])${escapeRegExp(word)}(?:$|[^\\p{L}])`, "u").test(authorText);

const plainWords = (text: string) =>
  Array.filter(text.toLowerCase().split(/[^\p{L}\p{N}]+/u), String.isNonEmpty);

const isSubsequence = (needle: ReadonlyArray<string>, haystack: ReadonlyArray<string>) =>
  Array.reduce(haystack, 0, (matched, word) =>
    matched < needle.length && needle[matched] === word ? matched + 1 : matched,
  ) === needle.length;

const firstSentence = (text: string) =>
  pipe(
    Array.fromIterable(SENTENCES.segment(text)),
    Array.map(({ segment }) => segment),
    Array.findFirst((segment) => String.isNonEmpty(segment.trim())),
    Option.getOrElse(() => text),
  );

const echoesMessage = (title: string, message: string) => {
  const titleWords = plainWords(title);

  return (
    Array.isNonEmptyReadonlyArray(titleWords) &&
    Array.some([firstSentence(message), message], (source) => {
      const sourceWords = plainWords(source);

      return (
        isSubsequence(titleWords, sourceWords) &&
        titleWords.length >= sourceWords.length * TITLE_VOICE_ECHO_COVERAGE
      );
    })
  );
};

interface TitleChecks {
  readonly title: string;
  readonly firstMessage: string;
  readonly authorTexts: ReadonlyArray<string>;
  readonly authorText: string;
  readonly threadText: string;
}

const CHECKS: ReadonlyArray<readonly [TitleViolation, (checks: TitleChecks) => boolean]> = [
  ["empty", ({ title }) => String.isEmpty(title)],
  [
    "dash",
    ({ title, authorText }) =>
      Array.some(DASH_FORMS, (form) => form.test(title) && !form.test(authorText)),
  ],
  [
    "aiWord",
    ({ title, threadText }) =>
      Array.some(AI_WORDS, (word) => containsWord(title, word) && !containsWord(threadText, word)),
  ],
  [
    "titleCase",
    ({ title, authorTexts }) => isTitleCase(title) && !Array.some(authorTexts, isTitleCase),
  ],
  [
    "casing",
    ({ title, authorTexts, authorText }) =>
      writesLowercase(authorTexts) &&
      Option.exists(
        Array.head(letterWords(title)),
        (word) => startsUpper(word) && !isAcronym(word) && !capitalisedByAuthor(authorText, word),
      ),
  ],
  ["trailingPeriod", ({ title }) => /(?:^|[^.])\.$/.test(title)],
  ["quotes", ({ title }) => title.length >= 2 && isQuote(title[0]) && isQuote(title.at(-1))],
  [
    "emoji",
    ({ title, authorText }) => EMOJI_PATTERN.test(title) && !EMOJI_PATTERN.test(authorText),
  ],
  ["colon", ({ title, authorText }) => STAGED_COLON.test(title) && !authorText.includes(": ")],
  ["contrast", ({ title }) => Array.some(CONTRASTS, (pattern) => pattern.test(title))],
  ["echo", ({ title, firstMessage }) => echoesMessage(title, firstMessage)],
];

export const titleViolations = (title: string, input: TitleVoiceInput) => {
  const authorTexts = [input.firstMessage, ...input.voiceSample];
  const authorText = Array.join(authorTexts, "\n");
  const checks: TitleChecks = {
    title,
    firstMessage: input.firstMessage,
    authorTexts,
    authorText,
    threadText: Array.join([authorText, ...Array.map(input.replies, ({ text }) => text)], "\n"),
  };

  return Array.filterMap(CHECKS, ([violation, broken]) =>
    broken(checks) ? Option.some(violation) : Option.none(),
  );
};
