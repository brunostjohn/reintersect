import { wordsOf } from "@reintersect/chat-structuring/acts";
import {
  isTitleCase,
  LINE_MAX_LENGTH,
  TITLE_MAX_LENGTH,
} from "@reintersect/chat-structuring/contract";
import { Array, type Either, HashSet, Option, pipe, Schema, String } from "effect";

export type FakeAnswer = Either.Either<unknown, string>;

export const FAKE_CONFIDENCE = 0.95;

export const FAKE_UNSURE_CONFIDENCE = 0.5;

export const UNSURE_MARKER = "e2e-unsure";

const MARKER_PREFIX = "e2e-";

const SLOW_MARKER = /e2e-slow(?:-(?<millis>\d{1,5}))?/;

const SLOW_DEFAULT_MS = 1500;

const SLOW_MAX_MS = 10_000;

const TITLE_WORDS = 8;

const MATCH_WORD_MIN_LENGTH = 4;

const FALLBACK_TITLE = "New conversation";

const REPAIR_MARKER = "\n\nYour previous answer had problems:";

const FILLER_WORDS = HashSet.fromIterable(
  String.split(
    "about after also been from have here into just like more need over some than that them then there they this what when where which will with would your",
    " ",
  ),
);

const WORD_EDGES = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu;

const DASHES = /[–—]/g;

const WRAPPED_IN_QUOTES = /^["'“‘`].*["'”’`]$/s;

const TRAILING_STOPS = /[.\s]+$/;

const SlowCapture = Schema.Struct({ millis: Schema.optional(Schema.NumberFromString) });

export const captures =
  <A, I>(pattern: RegExp, schema: Schema.Schema<A, I>) =>
  (text: string) =>
    Option.flatMap(Option.fromNullable(pattern.exec(text)), ({ groups }) =>
      Schema.decodeUnknownOption(schema)({ ...groups }),
    );

export const allCaptures =
  <A, I>(pattern: RegExp, schema: Schema.Schema<A, I>) =>
  (text: string) =>
    Array.filterMap(Array.fromIterable(text.matchAll(pattern)), ({ groups }) =>
      Schema.decodeUnknownOption(schema)({ ...groups }),
    );

export const textAfter = (text: string, marker: string) =>
  pipe(
    Option.liftPredicate(text.indexOf(marker), (index) => index >= 0),
    Option.map((index) => text.slice(index + marker.length)),
  );

export const textBefore = (text: string, marker: string) =>
  pipe(
    Option.liftPredicate(text.indexOf(marker), (index) => index >= 0),
    Option.match({ onNone: () => text, onSome: (index) => text.slice(0, index) }),
  );

export const withoutRepair = (prompt: string) => textBefore(prompt, REPAIR_MARKER);

export const linesWith =
  <A extends { readonly text: string }>(parse: (line: string) => Option.Option<A>) =>
  (block: string) =>
    Array.reduce(block.split("\n"), Array.empty<A>(), (parsed, line) =>
      Option.match(parse(line), {
        onSome: (entry) => Array.append(parsed, entry),
        onNone: () =>
          Array.match(parsed, {
            onEmpty: () => parsed,
            onNonEmpty: (known) => {
              const last = Array.lastNonEmpty(known);

              return Array.append(Array.initNonEmpty(known), {
                ...last,
                text: `${last.text}\n${line}`,
              });
            },
          }),
      }),
    );

export const slowMillis = (prompt: string) =>
  pipe(
    captures(SLOW_MARKER, SlowCapture)(prompt),
    Option.map(({ millis }) => Math.min(millis ?? SLOW_DEFAULT_MS, SLOW_MAX_MS)),
    Option.getOrElse(() => 0),
  );

const flat = (text: string) => text.replace(DASHES, " ").replace(/\s+/g, " ").trim();

const fitted = (text: string, maxLength: number) => {
  const points = Array.fromIterable(text);

  if (points.length <= maxLength) return text;

  const head = Array.join(Array.take(points, maxLength), "");
  const lastSpace = head.lastIndexOf(" ");

  return lastSpace > 0 ? head.slice(0, lastSpace) : head;
};

const unquoted = (text: string) =>
  WRAPPED_IN_QUOTES.test(text) && text.length > 1 ? text.slice(1, -1).trim() : text;

export const plainText = (text: string, maxLength: number) =>
  unquoted(fitted(flat(text), maxLength)).replace(TRAILING_STOPS, "");

const sentenceCased = (text: string) =>
  isTitleCase(text) ? String.capitalize(text.toLowerCase()) : String.capitalize(text);

export const workingTitle = (text: string) => {
  const words = Array.take(Array.filter(flat(text).split(" "), String.isNonEmpty), TITLE_WORDS);
  const title = sentenceCased(plainText(Array.join(words, " "), TITLE_MAX_LENGTH));

  return title === "" ? FALLBACK_TITLE : title;
};

export const latestLine = (text: string) => plainText(`Latest: ${flat(text)}`, LINE_MAX_LENGTH);

export const matchWords = (text: string) =>
  pipe(
    wordsOf(text),
    Array.map((word) => word.replace(WORD_EDGES, "")),
    Array.filter(
      (word) =>
        Array.fromIterable(word).length >= MATCH_WORD_MIN_LENGTH &&
        !HashSet.has(FILLER_WORDS, word) &&
        !word.startsWith(MARKER_PREFIX),
    ),
    Array.dedupe,
  );

export const sharedWords = (left: ReadonlyArray<string>, right: ReadonlyArray<string>) =>
  Array.intersection(left, right).length;
