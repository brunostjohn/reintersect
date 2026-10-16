import { Array as EffectArray, HashSet, Option, pipe } from "effect";
import { normalizeMemoryText } from "#store/contentHash";
import { queryEntityCandidates } from "./entityQuery";

const WORD_TOKEN = /[\p{L}\p{N}]+/gu;

const DATE_YEAR = /\b\d{4}\b/gu;

const DATE_DAY_MONTH_YEAR =
  /\b\d{1,2}\s+(?:january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{4}\b/giu;

const matchesOf = (text: string, pattern: RegExp) =>
  pipe(
    Option.fromNullable(text.match(pattern)),
    Option.getOrElse(() => EffectArray.empty<string>()),
  );

export const memoryTokens = (text: string) =>
  HashSet.fromIterable(matchesOf(normalizeMemoryText(text).toLowerCase(), WORD_TOKEN));

export const tokenJaccard = (left: HashSet.HashSet<string>, right: HashSet.HashSet<string>) => {
  const intersection = HashSet.reduce(
    left,
    0,
    (count, token) => count + (HashSet.has(right, token) ? 1 : 0),
  );
  const union = HashSet.size(left) + HashSet.size(right) - intersection;

  return union === 0 ? 0 : intersection / union;
};

const dateTokens = (text: string) =>
  pipe(
    [...matchesOf(text, DATE_DAY_MONTH_YEAR), ...matchesOf(text, DATE_YEAR)],
    EffectArray.map((token) => token.toLowerCase()),
    EffectArray.dedupe,
  );

export const specificity = (text: string) =>
  queryEntityCandidates(text).length + dateTokens(text).length;
