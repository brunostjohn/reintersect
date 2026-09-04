import { Buffer } from "node:buffer";
import { Array as EffectArray } from "effect";

const REPEATED_LINE_THRESHOLD = 3;
const KEY_LINE_LIMIT = 12;
const KEY_LINE_LENGTH_LIMIT = 400;
const KEY_LINE_PATTERNS = [
  /^\s*(?:Test Files|Tests|Test Suites|Snapshots|Duration)\s+/u,
  /\b\d+ (?:passed|failed|skipped|failing|passing|pending|errors?)\b/u,
  /^\s*(?:FAIL|✗|×|✖|PASS)\b/u,
  /\berror TS\d+\b/u,
  /^\s*(?:Error|TypeError|ReferenceError|SyntaxError|RangeError|AssertionError)\b/u,
  /^npm ERR!|^ERR_PNPM|^\s*ELIFECYCLE\b/u,
  /^={3,} .* ={3,}$/u,
  /\bexit(?:ed with)? code \d+\b/iu,
];

const ANSI_ESCAPE = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*[A-Za-z]`, "gu");

const stripAnsi = (line: string) => line.replace(ANSI_ESCAPE, "");

export const foldRepeatedLines = (text: string) => {
  const lines = text.split("\n");
  if (!EffectArray.isNonEmptyArray(lines)) return text;

  return EffectArray.groupWith(lines, (left, right) => left === right)
    .flatMap((run) =>
      run.length >= REPEATED_LINE_THRESHOLD ? [run[0], `[repeated ${run.length} times]`] : run,
    )
    .join("\n");
};

export const keyLinesOf = (text: string) => {
  const matches = Array.from(
    new Set(
      text
        .split("\n")
        .map((line) => stripAnsi(line).trimEnd())
        .filter((line) => KEY_LINE_PATTERNS.some((pattern) => pattern.test(line)))
        .map((line) => line.slice(0, KEY_LINE_LENGTH_LIMIT)),
    ),
  );
  const half = KEY_LINE_LIMIT / 2;

  return matches.length <= KEY_LINE_LIMIT
    ? matches
    : [...matches.slice(0, half), ...matches.slice(-half)];
};

export const utf8Prefix = (text: string, limit: number) =>
  Array.from(text).reduce(
    (state, character) => {
      if (state.full) return state;

      const bytes = Buffer.byteLength(character);
      if (state.bytes + bytes > limit) {
        return { bytes: state.bytes, full: true, text: state.text };
      }

      return {
        bytes: state.bytes + bytes,
        full: false,
        text: state.text + character,
      };
    },
    { bytes: 0, full: false, text: "" },
  ).text;

export const utf8Suffix = (text: string, limit: number) =>
  Array.from(text)
    .reverse()
    .reduce(
      (state, character) => {
        if (state.full) return state;

        const bytes = Buffer.byteLength(character);
        if (state.bytes + bytes > limit) {
          return { bytes: state.bytes, full: true, text: state.text };
        }

        return {
          bytes: state.bytes + bytes,
          full: false,
          text: character + state.text,
        };
      },
      { bytes: 0, full: false, text: "" },
    ).text;

const safeUtf8End = (bytes: Buffer, start: number, end: number): number => {
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(start, end));

    return end;
  } catch {
    return end === start ? start : safeUtf8End(bytes, start, end - 1);
  }
};

export const utf8Page = (text: string, offset: number, limit: number) => {
  const bytes = Buffer.from(text);
  const start = Math.min(offset, bytes.length);
  const candidateEnd = Math.min(bytes.length, start + limit);
  const end = safeUtf8End(bytes, start, candidateEnd);

  return {
    content: bytes.subarray(start, end).toString("utf8"),
    complete: end >= bytes.length,
    nextOffset: end,
  };
};

export interface CommandOutputCursor {
  readonly cursor: number;
  readonly offset: number;
}

export const encodeOutputCursor = (cursor: CommandOutputCursor) =>
  Buffer.from(JSON.stringify(cursor)).toString("base64url");

export const decodeOutputCursor = (cursor: string | undefined): CommandOutputCursor => {
  if (cursor === undefined) return { cursor: 0, offset: 0 };

  try {
    const value = JSON.parse(
      Buffer.from(cursor, "base64url").toString("utf8"),
    ) as CommandOutputCursor;

    return Number.isInteger(value.cursor) &&
      Number.isInteger(value.offset) &&
      value.cursor >= 0 &&
      value.offset >= 0
      ? value
      : { cursor: 0, offset: 0 };
  } catch {
    return { cursor: 0, offset: 0 };
  }
};
