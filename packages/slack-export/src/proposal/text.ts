import { Array } from "effect";
import { DEFAULT_CIRCLE_EMOJI } from "./deterministic.ts";

const MAX_NAME_LENGTH = 60;

export const MAX_REASON_LENGTH = 200;

const PICTOGRAPHIC = /\p{Extended_Pictographic}/u;

const GRAPHEMES = new Intl.Segmenter(undefined, { granularity: "grapheme" });

export const truncate = (value: string, maxLength: number) =>
  Array.fromIterable(value).slice(0, maxLength).join("").trim();

export const cleanName = (name: string) =>
  truncate(name.replace(/^#+/, "").replace(/\s+/g, " ").trim(), MAX_NAME_LENGTH);

export const normalizeEmoji = (emoji: string) => {
  const trimmed = emoji.trim();
  const graphemes = Array.fromIterable(GRAPHEMES.segment(trimmed));

  return graphemes.length === 1 && PICTOGRAPHIC.test(trimmed) ? trimmed : DEFAULT_CIRCLE_EMOJI;
};
