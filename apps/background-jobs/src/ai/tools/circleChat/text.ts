import { String } from "effect";

export const MESSAGE_MAX_CHARS = 1200;

export const EXCERPT_MAX_CHARS = 140;

const ELLIPSIS = "…";

export const boundedText = (value: string, max = MESSAGE_MAX_CHARS) => {
  const text = String.trim(value);
  const truncated = text.length > max;

  return { text: truncated ? `${String.trimEnd(text.slice(0, max))}${ELLIPSIS}` : text, truncated };
};

export const excerptText = (value: string) =>
  boundedText(value.replaceAll(/\s+/g, " "), EXCERPT_MAX_CHARS).text;
