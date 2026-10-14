import { harmonicMean, ratio } from "@reintersect/chat-structuring/metrics";
import { Array, HashSet } from "effect";

const STOPWORDS = HashSet.fromIterable([
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "but",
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
  "that",
  "the",
  "their",
  "this",
  "to",
  "was",
  "we",
  "with",
]);

export const contentTokens = (text: string) =>
  HashSet.fromIterable(
    Array.filter(
      text.toLowerCase().split(/[^\p{L}\p{N}]+/u),
      (token) => token !== "" && !HashSet.has(STOPWORDS, token),
    ),
  );

export const tokenF1 = (predicted: string, gold: string) => {
  const mine = contentTokens(predicted);
  const theirs = contentTokens(gold);
  const shared = HashSet.size(HashSet.intersection(mine, theirs));

  return harmonicMean(ratio(shared, HashSet.size(mine)), ratio(shared, HashSet.size(theirs)));
};
