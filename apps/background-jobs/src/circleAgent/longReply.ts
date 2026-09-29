import { Array, pipe, String } from "effect";

export const LONG_REPLY_MIN_SENTENCES = 4;

const SENTENCES = new Intl.Segmenter("en", { granularity: "sentence" });

const FENCED_CODE = /```[\s\S]*?```/g;

const MARKDOWN_LINK = /\[([^\]]*)\]\([^)]*\)/g;

const INLINE_TAG = /<[^>]+>/g;

const LIST_ITEM_START = /^[ \t]*(?:[-*+]|\d+[.)])[ \t]+/gm;

const BLOCK_BREAK = /\n[ \t]*\n/;

const sentencesIn = (block: string) =>
  Array.filter(Array.fromIterable(SENTENCES.segment(block)), ({ segment }) =>
    String.isNonEmpty(String.trim(segment)),
  ).length;

export const countSentences = (markdown: string) =>
  pipe(
    markdown
      .replace(FENCED_CODE, " ")
      .replace(MARKDOWN_LINK, "$1")
      .replace(INLINE_TAG, " ")
      .replace(LIST_ITEM_START, "\n\n"),
    String.split(BLOCK_BREAK),
    Array.map((block) => String.trim(block.replaceAll("\n", " "))),
    Array.filter(String.isNonEmpty),
    Array.map((block) => Math.max(1, sentencesIn(block))),
    Array.reduce(0, (total, count) => total + count),
  );

export const isLongReply = (markdown: string) =>
  countSentences(markdown) >= LONG_REPLY_MIN_SENTENCES;
