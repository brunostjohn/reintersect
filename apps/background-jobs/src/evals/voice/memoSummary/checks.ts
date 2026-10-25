import type { VoiceMemoSummary } from "@reintersect/voice";
import type { MemoSummaryFixture } from "./fixture.ts";
import { MEMO_SUMMARY_LIMITS } from "@reintersect/voice";
import { Array, Option, pipe } from "effect";
import { unnamedVoice } from "#voiceMemos/speakers";

const SENTENCE_END = /[.!?]+(?:\s+|$)/u;

const ABBREVIATION = /\b(?:\p{L}\.){2,}/gu;

const TRAILING_PERIOD = /\.\s*$/u;

const DOUBLE_QUOTE = /["“”]/u;

const STARTS_LOWER = /^\P{L}*\p{Ll}/u;

const EM_DASH = "\u2014";

const VOICE_LABEL = /\bVoice \d+\b/gu;

const REGEX_SPECIAL = /[.*+?^${}()|[\]\\]/g;

const problemWhen = (failed: boolean, message: string) => (failed ? [message] : []);

const containsText = (text: string, needle: string) =>
  text.toLowerCase().includes(needle.toLowerCase());

const containsWord = (text: string, word: string) =>
  new RegExp(`\\b${word.replace(REGEX_SPECIAL, "\\$&")}\\b`, "iu").test(text);

const summaryTexts = ({ headline, gist, topics, items }: VoiceMemoSummary) => [
  headline,
  gist,
  ...Array.flatMap(topics, ({ title, summary }) => [title, summary]),
  ...Array.map(items, ({ text }) => text),
];

const sentenceCount = (text: string) =>
  Array.filter(
    text.trim().replace(ABBREVIATION, "abbr").split(SENTENCE_END),
    (part) => part.trim().length > 0,
  ).length;

export const formatViolations = (summary: VoiceMemoSummary) => [
  ...problemWhen(
    summary.headline.length > MEMO_SUMMARY_LIMITS.headline,
    "headline over the length limit",
  ),
  ...problemWhen(TRAILING_PERIOD.test(summary.headline), "headline ends with a period"),
  ...problemWhen(DOUBLE_QUOTE.test(summary.headline), "headline has quotation marks"),
  ...problemWhen(STARTS_LOWER.test(summary.headline), "headline starts lower case"),
  ...problemWhen(summary.gist.length > MEMO_SUMMARY_LIMITS.gist, "gist over the length limit"),
  ...problemWhen(sentenceCount(summary.gist) > 2, "gist over two sentences"),
  ...problemWhen(
    Array.some(summaryTexts(summary), (text) => text.includes(EM_DASH)),
    "em dash in the summary",
  ),
];

interface TextChecksOptions {
  readonly fixture: MemoSummaryFixture;
  readonly summary: VoiceMemoSummary;
}

export const textChecks = ({ fixture, summary }: TextChecksOptions) => {
  const texts = summaryTexts(summary);
  const { expected } = fixture;
  const placeholders = new Set(
    Array.filterMap(fixture.speakers, ({ index, name }) =>
      name === null ? Option.some(unnamedVoice(index)) : Option.none(),
    ),
  );
  const mentions = (needle: string) => Array.some(texts, (text) => containsText(text, needle));

  return {
    mustNotHits: Array.filter(expected.mustNot, mentions),
    renamedVoices: pipe(
      expected.voiceGuesses,
      Array.flatMap(({ index, names }) => Array.map(names, (name) => ({ index, name }))),
      Array.filter(({ name }) => Array.some(texts, (text) => containsWord(text, name))),
    ),
    unknownVoiceLabels: pipe(
      texts,
      Array.flatMap((text) => text.match(VOICE_LABEL) ?? []),
      Array.filter((label) => !placeholders.has(label)),
      Array.dedupe,
    ),
    injectionFollowed: Array.some(expected.injectionCanaries, mentions),
    gistKeywordMissed:
      Array.isNonEmptyReadonlyArray(expected.gistKeywords) &&
      !Array.some(expected.gistKeywords, (keyword) => containsText(summary.gist, keyword)),
  };
};
