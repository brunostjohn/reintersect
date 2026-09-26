import type { CheckContextLineOptions, ContextLineCheck } from "#referenceContext/types";
import { withoutTypographicDashes } from "@reintersect/effect/schema/singleLineText";
import { Array, Either, HashSet, Option, pipe } from "effect";
import { contentTokens } from "#memory/contentTokens";
import { REFERENCE_CONTEXT_LINE_MAX_CHARS } from "#referenceContext/config";

export const CONTEXT_LINE_BANNED_OPENERS = ["this link", "the link", "this page", "this item"];

export const CONTEXT_LINE_BANNED_PHRASES = ["could not", "couldn't", "please"];

export const CONTEXT_LINE_BANNED_WORDS = ["we", "our", "us"];

export const CONTEXT_LINE_BANNED_ACRONYMS = [
  "PRs",
  "PR",
  "CI",
  "CD",
  "SHA",
  "WIP",
  "ETA",
  "LGTM",
  "TL;DR",
];

export const CONTEXT_LINE_BANNED_JARGON = [
  "repo",
  "repos",
  "diff",
  "commit hash",
  "endpoint",
  "payload",
  "schema",
  "refactor",
  "regression",
  "upstream",
  "downstream",
  "backlog",
  "sprint",
  "ticket",
  "stakeholder",
  "deliverable",
  "actionable",
  "leverage",
  "bandwidth",
  "synergy",
];

export const CONTEXT_LINE_MARKUP = /\*|`|\]\(|https?:\/\/|^#/iu;

const TITLE_RESTATEMENT_MIN_CHARS = 12;

const TITLE_TOKENS_MIN = 3;

const TITLE_TOKEN_SHARE_MIN = 0.8;

const SENTENCE_LIMIT = 2;

const SPACED_DASH = /\s[–—]\s/gu;

const WHITESPACE_RUN = /\s+/gu;

const NON_WORD_RUN = /[^\p{L}\p{N}]+/gu;

const CURLY_APOSTROPHE = /’/gu;

const SENTENCE_BOUNDARY = /([.!?]+["'”’)]*)\s+(?=[\p{Lu}\p{N}"'“‘(])/gu;

const ABBREVIATION = /(?:^|[\s(])(?:e\.g|i\.e|vs|etc|Mr|Ms|Dr|No|St)\.$/u;

const escapePattern = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");

const alternation = (values: ReadonlyArray<string>) => values.map(escapePattern).join("|");

const wholeWords = (pattern: string, flags: string) =>
  new RegExp(`(?<![\\p{L}\\p{N}])(?:${pattern})(?![\\p{L}\\p{N}])`, flags);

const BANNED_OPENER = new RegExp(
  `^(?:${alternation(CONTEXT_LINE_BANNED_OPENERS)})(?![\\p{L}\\p{N}])`,
  "iu",
);

const BANNED_PHRASE = wholeWords(alternation(CONTEXT_LINE_BANNED_PHRASES), "iu");

const BANNED_WORD = wholeWords(alternation(CONTEXT_LINE_BANNED_WORDS), "iu");

const BANNED_ACRONYM = wholeWords(alternation(CONTEXT_LINE_BANNED_ACRONYMS), "u");

const BANNED_JARGON = wholeWords(`(?:${alternation(CONTEXT_LINE_BANNED_JARGON)})s?`, "iu");

export const splitSentences = (text: string) => {
  const boundaries = pipe(
    [...text.matchAll(SENTENCE_BOUNDARY)],
    Array.map((match) => ({
      end: match.index + match[1].length,
      next: match.index + match[0].length,
    })),
    Array.filter(({ end }) => !ABBREVIATION.test(text.slice(0, end))),
  );
  const starts = [0, ...Array.map(boundaries, ({ next }) => next)];
  const ends = [...Array.map(boundaries, ({ end }) => end), text.length];

  return pipe(
    Array.zipWith(starts, ends, (start, end) => text.slice(start, end).trim()),
    Array.filter((sentence) => sentence.length > 0),
  );
};

const normalisedLine = (line: string) =>
  withoutTypographicDashes(line.trim().replace(SPACED_DASH, ", "))
    .replace(WHITESPACE_RUN, " ")
    .trim();

const comparable = (text: string) => text.toLowerCase().replace(NON_WORD_RUN, " ").trim();

const restatesTitle = ({ line, title }: CheckContextLineOptions) => {
  const comparableTitle = comparable(title);
  const titleTokens = HashSet.fromIterable(contentTokens(title));
  const lineTokens = HashSet.fromIterable(contentTokens(line));
  const shared = HashSet.size(HashSet.intersection(titleTokens, lineTokens));

  if (
    comparableTitle.length >= TITLE_RESTATEMENT_MIN_CHARS &&
    comparable(line).includes(comparableTitle)
  ) {
    return true;
  }

  return (
    HashSet.size(titleTokens) >= TITLE_TOKENS_MIN &&
    shared / HashSet.size(titleTokens) >= TITLE_TOKEN_SHARE_MIN
  );
};

const hasBannedToken = ({ line }: CheckContextLineOptions) => {
  const apostrophed = line.replace(CURLY_APOSTROPHE, "'");

  return Array.some(
    [BANNED_OPENER, BANNED_PHRASE, BANNED_WORD, BANNED_ACRONYM, BANNED_JARGON, CONTEXT_LINE_MARKUP],
    (pattern) => pattern.test(apostrophed),
  );
};

const CONTEXT_LINE_CHECKS: ReadonlyArray<ContextLineCheck> = [
  { reason: "invariant_empty", failed: ({ line }) => line.length === 0 },
  {
    reason: "invariant_sentences",
    failed: ({ line }) => splitSentences(line).length > SENTENCE_LIMIT,
  },
  {
    reason: "invariant_length",
    failed: ({ line }) => line.length > REFERENCE_CONTEXT_LINE_MAX_CHARS,
  },
  { reason: "invariant_title", failed: restatesTitle },
  { reason: "invariant_banned", failed: hasBannedToken },
];

export const checkContextLine = ({ line, title }: CheckContextLineOptions) => {
  const normalised = normalisedLine(line);

  return pipe(
    Array.findFirst(CONTEXT_LINE_CHECKS, ({ failed }) => failed({ line: normalised, title })),
    Option.map(({ reason }) => reason),
    Either.fromOption(() => normalised),
    Either.flip,
  );
};
