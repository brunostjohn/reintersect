import type { MemoMessageTextOptions } from "#stories/units/memos";
import { Array, pipe, String } from "effect";
import { memoMessageText } from "#stories/units/memos";

export const STORY_EVIDENCE_EXCERPT_MAX_CHARS = 400;

export const STORY_EVIDENCE_ELLIPSIS = "…";

const WHITESPACE = /\s+/g;

const TRAILING_BREAK = /[\s,;:.–—-]+$/u;

const SENTENCE_END = /[.!?…]$/u;

const VOICE_MEMO_WITHOUT_WORDS = /\[voice memo [^\]\n]*?, (?:transcript pending|no transcript)\]/gu;

const VOICE_MEMO_ASSET = /(\[voice memo [^\]\n]*?) asset:[^\]\s]+\]/gu;

const MARKDOWN_MARKUP: ReadonlyArray<readonly [RegExp, string]> = [
  [/```[^\n]*/g, " "],
  [/!\[([^\]]*)\]\([^)]*\)/g, "$1"],
  [/\[([^\]]+)\]\([^)]*\)/g, "$1"],
  [/^[ \t]{0,3}#{1,6}[ \t]+/gm, ""],
  [/^[ \t]{0,3}>[ \t]?/gm, ""],
  [/^[ \t]*(?:[-*+]|\d+[.)])[ \t]+/gm, ""],
  [/^[ \t]*[-*_:|][-*_:| \t]{2,}$/gm, ""],
  [/\|/g, " "],
  [/`([^`]*)`/g, "$1"],
  [/\*\*(?=\S)(.+?)(?<=\S)\*\*/g, "$1"],
  [/(?<!\w)__(?=\S)(.+?)(?<=\S)__(?!\w)/g, "$1"],
  [/\*(?=\S)(.+?)(?<=\S)\*/g, "$1"],
  [/(?<!\w)_(?=\S)(.+?)(?<=\S)_(?!\w)/g, "$1"],
  [/~~(.+?)~~/g, "$1"],
];

export const collapseWhitespace = (text: string) => text.replace(WHITESPACE, " ").trim();

export const markdownToPlainText = (markdown: string) =>
  collapseWhitespace(
    Array.reduce(MARKDOWN_MARKUP, markdown, (text, [markup, replacement]) =>
      text.replace(markup, replacement),
    ),
  );

export const cutText = (text: string, maxChars: number) => {
  const chars = Array.fromIterable(collapseWhitespace(text));

  if (chars.length <= maxChars) return Array.join(chars, "");

  const window = Array.join(Array.take(chars, maxChars), "");
  const boundary = window.lastIndexOf(" ");
  const kept =
    boundary > 0 ? window.slice(0, boundary) : Array.join(Array.take(chars, maxChars - 1), "");

  return `${kept.replace(TRAILING_BREAK, "")}${STORY_EVIDENCE_ELLIPSIS}`;
};

export const cutExcerpt = (text: string) => cutText(text, STORY_EVIDENCE_EXCERPT_MAX_CHARS);

const withoutVoiceMemoAudio = (text: string) =>
  text.replace(VOICE_MEMO_WITHOUT_WORDS, " ").replace(VOICE_MEMO_ASSET, "$1]");

export const messageExcerpt = (text: string) => cutExcerpt(withoutVoiceMemoAudio(text));

export const contentExcerpt = (options: MemoMessageTextOptions) =>
  messageExcerpt(memoMessageText(options));

export const markdownExcerpt = (markdown: string) =>
  cutExcerpt(markdownToPlainText(withoutVoiceMemoAudio(markdown)));

export const asSentence = (text: string) => {
  const trimmed = collapseWhitespace(text);

  return trimmed === "" || SENTENCE_END.test(trimmed) ? trimmed : `${trimmed}.`;
};

export const joinSentences = (parts: ReadonlyArray<string>) =>
  pipe(parts, Array.map(asSentence), Array.filter(String.isNonEmpty), Array.join(" "));
