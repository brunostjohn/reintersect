import { Array } from "effect";

interface NormalizedUnit {
  readonly value: string;
  readonly rawStart: number;
  readonly rawEnd: number;
}

export interface NormalizedAnchorText {
  readonly text: string;
  readonly units: readonly NormalizedUnit[];
}

const TOKEN_PATTERN = /\s+|[\s\S]/gu;
const WHITESPACE_PATTERN = /^\s/u;

const normalizeToken = (token: string) =>
  WHITESPACE_PATTERN.test(token) ? " " : token.toLowerCase();

export const normalizeAnchorText = (text: string): NormalizedAnchorText => {
  const units = Array.flatMap(Array.fromIterable(text.matchAll(TOKEN_PATTERN)), (match) =>
    Array.map(normalizeToken(match[0]).split(""), (value) => ({
      value,
      rawStart: match.index,
      rawEnd: match.index + match[0].length,
    })),
  );

  return { text: units.map((unit) => unit.value).join(""), units };
};

export const normalizeAnchorNeedle = (text: string) => normalizeAnchorText(text).text.trim();
