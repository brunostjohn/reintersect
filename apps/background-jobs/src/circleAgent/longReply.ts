import { Array, pipe, String } from "effect";

export const LONG_REPLY_MIN_SENTENCES = 10;

const SENTENCES = new Intl.Segmenter("en", { granularity: "sentence" });

const FENCED_CODE = /```[\s\S]*?```/g;

const SELF_CLOSING_TAG = /<[A-Za-z][\w.]*\b(?:"[^"]*"|'[^']*'|\{[^}]*\}|[^"'{}<>])*\/>/g;

const BLOCK_TAG =
  /<(Chart|Stats|Facts|Steps|Items|Callout|Quote)\b(?:"[^"]*"|'[^']*'|\{[^}]*\}|[^"'{}<>])*>[\s\S]*?<\/\1\s*>/g;

const MARKDOWN_LINK = /\[([^\]]*)\]\([^)]*\)/g;

const INLINE_TAG = /<[^>]+>/g;

const TABLE_ROW = /^[ \t]*\|.*$/gm;

const QUOTE_LINE = /^[ \t]*>.*$/gm;

const LIST_ITEM = /^[ \t]*(?:[-*+]|\d+[.)])[ \t]+.*(?:\n[ \t]+\S.*)*$/gm;

const BLOCK_BREAK = /\n[ \t]*\n/;

const sentencesIn = (block: string) =>
  Array.filter(Array.fromIterable(SENTENCES.segment(block)), ({ segment }) =>
    String.isNonEmpty(String.trim(segment)),
  ).length;

export const countSentences = (markdown: string) =>
  pipe(
    markdown
      .replace(FENCED_CODE, " ")
      .replace(SELF_CLOSING_TAG, " ")
      .replace(BLOCK_TAG, " ")
      .replace(MARKDOWN_LINK, "$1")
      .replace(INLINE_TAG, " ")
      .replace(TABLE_ROW, "")
      .replace(QUOTE_LINE, "")
      .replace(LIST_ITEM, ""),
    String.split(BLOCK_BREAK),
    Array.map((block) => String.trim(block.replaceAll("\n", " "))),
    Array.filter(String.isNonEmpty),
    Array.map((block) => Math.max(1, sentencesIn(block))),
    Array.reduce(0, (total, count) => total + count),
  );

export const isLongReply = (markdown: string) =>
  countSentences(markdown) >= LONG_REPLY_MIN_SENTENCES;
