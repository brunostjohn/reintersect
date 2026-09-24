import { Array, HashSet } from "effect";

export const QUESTION_TEXT_MAX_CHARS = 400;

export const MINIMUM_REPLY_WORDS = 2;

const MINIMUM_WORDS_AFTER_OPENER = 2;

const MINIMUM_WORDS_AFTER_OPENER_PHRASE = 3;

const QUESTION_OPENERS = HashSet.make(
  "who",
  "what",
  "when",
  "where",
  "why",
  "how",
  "which",
  "does",
  "do",
  "did",
  "is",
  "are",
  "can",
  "could",
  "should",
  "would",
  "will",
  "has",
  "have",
);

export const QUESTION_OPENER_PHRASES = HashSet.make("any idea", "anyone know");

const WHITESPACE_RUN = /\s+/u;

const WHITESPACE_RUNS = /\s+/gu;

const SENTENCE_BOUNDARY = /[.!?\n]+/u;

const EDGE_NON_LETTERS = /^[^\p{L}]+|[^\p{L}]+$/gu;

const WORD_CHARACTER = /[\p{L}\p{N}]/u;

const LINK_REFERENCE = /\S+[^\S\r\n]\((?:https?:\/\/|www\.)[^)\s]*\)/gu;

const LINK = /(?:https?:\/\/|www\.)\S+/gu;

const MENTION_CHIP =
  /@[\p{L}\p{N}][\p{L}\p{N}\p{M}'’._-]*(?:[^\S\r\n]+(?!(?:Who|What|When|Where|Why|How|Which|Does|Do|Did|Is|Are|Can|Could|Should|Would|Will|Has|Have|Any|Anyone)\b)\p{Lu}[\p{L}\p{N}\p{M}'’._-]*){0,3}/gu;

export interface ReplyQuestionParts {
  readonly body: string;
  readonly names: ReadonlyArray<string>;
}

export const replyQuestionParts = (text: string): ReplyQuestionParts => ({
  body: text
    .replaceAll(LINK_REFERENCE, " ")
    .replaceAll(LINK, " ")
    .replaceAll(MENTION_CHIP, " ")
    .replaceAll(WHITESPACE_RUNS, " ")
    .trim(),
  names: Array.map([...text.matchAll(MENTION_CHIP)], ([match]) => match.slice(1).trim()),
});

const wordsOf = (text: string) =>
  Array.filter(text.split(WHITESPACE_RUN), (word) => WORD_CHARACTER.test(word));

const openerOf = (word: string | undefined) =>
  (word ?? "").toLowerCase().replaceAll(EDGE_NON_LETTERS, "");

const opensQuestion = (sentence: string) => {
  const words = wordsOf(sentence);
  const opener = openerOf(words[0]);

  if (HashSet.has(QUESTION_OPENERS, opener)) {
    return words.length >= MINIMUM_WORDS_AFTER_OPENER + 1;
  }

  return (
    HashSet.has(QUESTION_OPENER_PHRASES, `${opener} ${openerOf(words[1])}`) &&
    words.length >= MINIMUM_WORDS_AFTER_OPENER_PHRASE + 2
  );
};

export const looksLikeQuestion = (text: string) => {
  const trimmed = text.trim();

  if (trimmed.length === 0 || trimmed.length > QUESTION_TEXT_MAX_CHARS) return false;

  const { body } = replyQuestionParts(trimmed);

  if (wordsOf(body).length < MINIMUM_REPLY_WORDS) return false;
  if (body.includes("?")) return true;

  return Array.some(body.split(SENTENCE_BOUNDARY), opensQuestion);
};
