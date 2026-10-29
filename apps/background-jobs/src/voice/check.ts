import { Array, RegExp as EffectRegExp, Option, pipe, String } from "effect";
import {
  AI_WORDS,
  BOLD_LABEL,
  CONTRAST_EXCEPTIONS,
  CONTRASTS,
  DASH_FORMS,
  EMOJI_GRAPHEME,
  RESTATED_CONTRAST,
  STAGED_OPENER,
  STOCK_PHRASES,
} from "#voice/rules";

export type ProseViolation =
  | "dash"
  | "aiWord"
  | "contrast"
  | "stagedColon"
  | "stockPhrase"
  | "boldLabel"
  | "emojiCap"
  | "productNickname";

export interface ProseCheckOptions {
  readonly emojiCap: number;
  readonly productName?: boolean;
}

const GRAPHEMES = new Intl.Segmenter("en", { granularity: "grapheme" });

const EMOJI_SHORTCODE = /(?<![\w:]):(?![0-9]+:)[a-z0-9_+-]+:(?![\w:])/gi;

export const SENTENCE_BREAK = /\n+|(?<=[.!?])\s+/;

const TERMINAL_PUNCTUATION = /[.!?]+$/;

const MARKDOWN_MASKS: ReadonlyArray<readonly [RegExp, string]> = [
  [/[\u2018\u2019]/g, "'"],
  [/(```|~~~)[\s\S]*?(?:\1|$)/g, "\n"],
  [/``[^\n]*?``|`[^`\n]*`/g, "code"],
  [/!?\[([^\]\n]*)\]\([^)\n]*\)/g, "$1"],
  [/<[a-z][a-z0-9+.-]*:[^>\s]*>/gi, "link"],
  [/\b(?:[a-z][a-z0-9+.-]*:\/\/|www\.)\S+/gi, "link"],
  [/^[ \t|:*_-]+$/gm, ""],
  [/^[ \t]*(?:>[ \t]?)*(?:#{1,6}[ \t]+|(?:[-*+]|\d+[.)])[ \t]+)?/gm, ""],
];

const PRODUCT_NICKNAME = /(?<![\p{L}\p{N}])rei(?![\p{L}\p{N}])/iu;

const STOCK_PHRASE = new RegExp(
  `(?<![\\p{L}\\p{N}])(?:${Array.join(Array.map(STOCK_PHRASES, EffectRegExp.escape), "|")})`,
  "iu",
);

const FEEDBACK: Readonly<Record<ProseViolation, string>> = {
  dash: "Replace every dash used as punctuation with a comma or a period, or reword the sentence.",
  aiWord: "Replace stock AI words such as delve, crucial, robust and leverage with plain words.",
  contrast: "Drop the not X but Y contrast and state the point directly.",
  stagedColon:
    'Drop the staged opener before the colon, such as "Here\'s the thing:", and make the point directly.',
  stockPhrase:
    'Drop chatbot openers and sign-offs such as "Great question", "I hope this helps" and "Let me know if you need anything".',
  boldLabel: "Write each bold label such as **Summary:** as part of a plain sentence instead.",
  emojiCap: "Use fewer emoji, or none at all.",
  productNickname: "Call the product and its agent Reintersect, never Rei.",
};

const wordStem = (word: string) =>
  word.endsWith("e")
    ? `${EffectRegExp.escape(word.slice(0, -1))}(?:e|ing)`
    : EffectRegExp.escape(word);

export const containsWord = (text: string, word: string) =>
  new RegExp(`(?:^|[^\\p{L}])${wordStem(word)}`, "iu").test(text);

export const countEmoji = (text: string) =>
  Array.filter(Array.fromIterable(GRAPHEMES.segment(text)), ({ segment }) =>
    EMOJI_GRAPHEME.test(segment),
  ).length + Array.fromIterable(text.matchAll(EMOJI_SHORTCODE)).length;

const maskMarkdown = (text: string) =>
  Array.reduce(MARKDOWN_MASKS, text, (masked, [pattern, replacement]) =>
    masked.replace(pattern, replacement),
  );

const clausesOf = (text: string) =>
  pipe(
    text.split(SENTENCE_BREAK),
    Array.map((sentence) => sentence.trim().replace(TERMINAL_PUNCTUATION, "")),
    Array.filter(String.isNonEmpty),
  );

const isContrast = (clause: string) =>
  RESTATED_CONTRAST.test(clause) ||
  (Array.some(CONTRASTS, (pattern) => pattern.test(clause)) &&
    !Array.some(CONTRAST_EXCEPTIONS, (pattern) => pattern.test(clause)));

interface ProseChecks {
  readonly text: string;
  readonly clauses: ReadonlyArray<string>;
  readonly emojiCap: number;
  readonly productName: boolean;
}

const CHECKS: ReadonlyArray<readonly [ProseViolation, (checks: ProseChecks) => boolean]> = [
  ["dash", ({ text }) => Array.some(DASH_FORMS, (form) => form.test(text))],
  ["aiWord", ({ text }) => Array.some(AI_WORDS, (word) => containsWord(text, word))],
  ["contrast", ({ clauses }) => Array.some(clauses, isContrast)],
  ["stagedColon", ({ clauses }) => Array.some(clauses, (clause) => STAGED_OPENER.test(clause))],
  ["stockPhrase", ({ text }) => STOCK_PHRASE.test(text)],
  ["boldLabel", ({ text }) => BOLD_LABEL.test(text)],
  ["emojiCap", ({ text, emojiCap }) => countEmoji(text) > emojiCap],
  ["productNickname", ({ text, productName }) => productName && PRODUCT_NICKNAME.test(text)],
];

export const proseViolations = (
  text: string,
  { emojiCap, productName = false }: ProseCheckOptions,
) => {
  const masked = maskMarkdown(text);
  const checks: ProseChecks = {
    text: masked,
    clauses: clausesOf(masked),
    emojiCap,
    productName,
  };

  return Array.filterMap(CHECKS, ([violation, broken]) =>
    broken(checks) ? Option.some(violation) : Option.none(),
  );
};

export const proseFeedback = (violations: ReadonlyArray<ProseViolation>) =>
  Array.join(
    Array.map(Array.dedupe(violations), (violation) => FEEDBACK[violation]),
    "\n",
  );
