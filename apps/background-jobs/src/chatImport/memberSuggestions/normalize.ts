import type { NormalizedIdentity } from "#chatImport/memberSuggestions/types";
import { Array, HashMap, HashSet, Option, pipe, String } from "effect";
import {
  CONFUSABLES,
  CYRILLIC_LETTERS,
  DECORATION_GLYPHS,
  GREEK_DIGRAPHS,
  GREEK_LETTERS,
  IDENTITY_TAGS,
  LEET_DIGITS,
  ONE_READINGS,
} from "#chatImport/memberSuggestions/glyphs";

const RIGHT_TO_LEFT_OVERRIDE = /\u202E([^\u202C]*)\u202C?/gu;

const FLAG = /(?<![\u{1F1E6}-\u{1F1FF}])[\u{1F1E6}-\u{1F1FF}]{2}(?![\u{1F1E6}-\u{1F1FF}])/gu;

const DISCRIMINATOR = /#\d{4}\s*$/u;

const INVISIBLE = /[\p{Cf}\u115F\u1160\u3164\uFFA0\u2800]/gu;

const MARKS = /\p{M}/gu;

const APOSTROPHES = /['’ʼ`]/gu;

const XX_WRAPPER = /^[xX]{2,}[\s_.-]*(.+?)[\s_.-]*[xX]{2,}$/u;

const SEPARATORS = /[^\p{L}\p{N}@$]+/gu;

const LOWER_UPPER = /(\p{Ll})(\p{Lu})/gu;

const LATIN = /\p{Script=Latin}/u;

const LATIN_ONLY = /^\p{Script=Latin}+$/u;

const CYRILLIC = /\p{Script=Cyrillic}/u;

const GREEK = /\p{Script=Greek}/u;

const DIGITS = /^\d+$/u;

const TRAILING_DIGITS = /\d+$/u;

const NON_LEET_DIGITS = /[2689]/u;

const LETTERS_ONLY = /^\p{L}+$/u;

const SPACED_LETTERS_MIN = 3;

const CAMEL_PART_MIN = 2;

type Rewrite = readonly [RegExp, string];

const CYRILLIC_REWRITES: ReadonlyArray<Rewrite> = [
  [/ii$/u, "i"],
  [/ii$/u, "y"],
  [/ii$/u, "iy"],
  [/ks/gu, "x"],
  [/iya/gu, "ia"],
  [/kh/gu, "h"],
];

const GREEK_REWRITES: ReadonlyArray<Rewrite> = [
  [/^gi/u, "y"],
  [/^gi/u, "yi"],
];

const characters = (text: string) => Array.fromIterable(text);

const mapCharacters = (text: string, table: HashMap.HashMap<string, string>) =>
  Array.join(
    Array.map(characters(text), (character) =>
      Option.getOrElse(HashMap.get(table, character), () => character),
    ),
    "",
  );

const visualOrder = (text: string) =>
  text.replace(RIGHT_TO_LEFT_OVERRIDE, (_match, inner: string) =>
    Array.join(Array.reverse(characters(inner)), ""),
  );

const foldText = (raw: string) =>
  pipe(
    visualOrder(raw).replace(DISCRIMINATOR, "").replace(FLAG, " "),
    (text) => mapCharacters(text, DECORATION_GLYPHS).normalize("NFKC"),
    (text) => text.replace(INVISIBLE, "").normalize("NFD").replace(MARKS, ""),
    (text) => text.trim().replace(XX_WRAPPER, "$1"),
    (text) => text.replace(APOSTROPHES, "").replace(SEPARATORS, " "),
  );

const splitCamelCase = (word: string) => {
  const parts = word.replace(LOWER_UPPER, "$1 $2").split(" ");

  return Array.every(parts, (part) => characters(part).length >= CAMEL_PART_MIN) ? parts : [word];
};

const isSingleLetter = (word: string) => characters(word).length === 1 && LETTERS_ONLY.test(word);

const joinSpacedLetters = (words: ReadonlyArray<string>) =>
  Array.match(words, {
    onEmpty: () => Array.empty<string>(),
    onNonEmpty: (nonEmpty) =>
      Array.flatMap(
        Array.groupWith(nonEmpty, (left, right) => isSingleLetter(left) && isSingleLetter(right)),
        (run) =>
          run.length >= SPACED_LETTERS_MIN && isSingleLetter(Array.headNonEmpty(run))
            ? [Array.join(run, "")]
            : run,
      ),
  });

const rewrites = (word: string, rules: ReadonlyArray<Rewrite>) =>
  Array.filter(
    Array.map(rules, ([pattern, replacement]) => word.replace(pattern, replacement)),
    (rewritten) => rewritten !== word,
  );

const transliterateCyrillic = (word: string) => {
  const primary = mapCharacters(word, CYRILLIC_LETTERS);

  return [primary, ...rewrites(primary, CYRILLIC_REWRITES)];
};

const transliterateGreek = (word: string) => {
  const primary = mapCharacters(
    Array.reduce(GREEK_DIGRAPHS, word, (text, [digraph, latin]) => text.replaceAll(digraph, latin)),
    GREEK_LETTERS,
  );

  return [primary, ...rewrites(primary, GREEK_REWRITES)];
};

const scriptForms = (word: string) => {
  const latin = LATIN.test(word);
  const cyrillic = CYRILLIC.test(word);
  const greek = GREEK.test(word);
  const lookalike = mapCharacters(word, CONFUSABLES).toLowerCase();
  const lookalikes = Array.filter([lookalike], (form) => LATIN_ONLY.test(form));

  if (latin && (cyrillic || greek)) return [lookalike];
  if (cyrillic) return [...transliterateCyrillic(word.toLowerCase()), ...lookalikes];
  if (greek) return [...transliterateGreek(word.toLowerCase()), ...lookalikes];

  return [word.toLowerCase()];
};

const decodeLeet = (word: string, one: string) =>
  mapCharacters(word.replace(/^@/u, "").replaceAll("1", one), LEET_DIGITS);

const leetForms = (word: string) => {
  if (DIGITS.test(word)) return [];

  const withoutTrailing = word.replace(TRAILING_DIGITS, "");
  const trailing = word.slice(withoutTrailing.length);
  const stripped = decodeLeet(withoutTrailing, "i");
  const decoded = Array.map(ONE_READINGS, (one) => decodeLeet(word, one));
  const stripFirst = trailing.length >= 2 || NON_LEET_DIGITS.test(trailing);

  return pipe(
    stripFirst ? [stripped, ...decoded] : [...decoded, stripped],
    Array.filter((form) => LETTERS_ONLY.test(form)),
    Array.dedupe,
  );
};

const wordForms = (word: string) =>
  Array.match(pipe(scriptForms(word), Array.flatMap(leetForms), Array.dedupe), {
    onEmpty: () => Option.none<Array.NonEmptyReadonlyArray<string>>(),
    onNonEmpty: (forms) => Option.some(forms),
  });

export const normalizeIdentity = (raw: string) => {
  const words = pipe(
    foldText(raw).split(" "),
    Array.filter(String.isNonEmpty),
    Array.flatMap(splitCamelCase),
    joinSpacedLetters,
    Array.filterMap(wordForms),
    Array.filter((forms) => !HashSet.has(IDENTITY_TAGS, Array.headNonEmpty(forms))),
  );
  const primaries = Array.map(words, (forms) => Array.headNonEmpty(forms));

  return {
    original: raw,
    readable: Array.join(primaries, " "),
    fused: Array.join(primaries, ""),
    words,
    tokens: Array.dedupe(Array.flatten(words)),
  } satisfies NormalizedIdentity;
};

export const normalizeEmailLocalPart = (localPart: string) =>
  normalizeIdentity(localPart.replace(/\+.*$/u, ""));
