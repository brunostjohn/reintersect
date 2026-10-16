import type { SourceFile } from "./types";
import { Array, Option, pipe } from "effect";

const MASKED_TOKENS =
  /\/\/[^\n]*|\/\*[\s\S]*?\*\/|`(?:\\[\s\S]|[^\\`])*`?|(?<![\w$])(["'])(?:\\.|(?!\1)[^\\\n])*\1?/gu;

const BRACKET_DEPTH: Readonly<Record<string, number>> = {
  "(": 1,
  "[": 1,
  "{": 1,
  ")": -1,
  "]": -1,
  "}": -1,
};

export interface ScannedSource {
  readonly source: SourceFile;
  readonly masked: string;
  readonly depths: ReadonlyArray<number>;
}

export const maskSource = (text: string) =>
  text.replace(MASKED_TOKENS, (token) => token.replace(/[^\n]/gu, " "));

export const scanSource = (source: SourceFile): ScannedSource => {
  const masked = maskSource(source.text);

  return {
    source,
    masked,
    depths: Array.scan(masked.split(""), 0, (depth, char) => depth + (BRACKET_DEPTH[char] ?? 0)),
  };
};

export const enclosingOpener = (scanned: ScannedSource, index: number) =>
  pipe(
    Option.fromNullable(scanned.depths[index]),
    Option.flatMap((depth) =>
      Array.findLastIndex(scanned.depths.slice(0, index), (before) => before === depth - 1),
    ),
    Option.filter((opener) => opener >= 0),
  );

export const closingIndex = (scanned: ScannedSource, opener: number) =>
  pipe(
    Option.fromNullable(scanned.depths[opener]),
    Option.flatMap((depth) =>
      Array.findFirstIndex(
        scanned.depths.slice(opener + 1),
        (after, offset) => after === depth && offset > 0,
      ),
    ),
    Option.map((offset) => opener + offset),
  );

const CALLEE = /([A-Za-z_$][\w$]*)\s*$/u;

export const calleeBefore = (scanned: ScannedSource, opener: number) =>
  pipe(
    Option.liftPredicate(opener, (index) => scanned.masked[index] === "("),
    Option.flatMap((index) => Option.fromNullable(CALLEE.exec(scanned.masked.slice(0, index)))),
    Option.flatMap(([, name]) => Option.fromNullable(name)),
  );

export const matchesOf = (pattern: RegExp, text: string) =>
  Array.fromIterable(text.matchAll(pattern));
