import type { DiffHunk, DiffLine, ParsedPatch, ReviewLineRange } from "./types";
import { Array, Option } from "effect";

const HUNK_HEADER = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/u;

interface HunkCursor {
  readonly oldLine: number;
  readonly newLine: number;
  readonly oldLeft: number;
  readonly newLeft: number;
}

interface HunkStart extends HunkCursor {
  readonly header: string;
  readonly index: number;
}

interface HunkScan {
  readonly cursor: HunkCursor;
  readonly lines: DiffLine[];
}

const count = (value: string | undefined) => (value === undefined ? 1 : Number(value));

const hunkStart = (line: string, index: number): Option.Option<HunkStart> =>
  Option.map(Option.fromNullable(HUNK_HEADER.exec(line)), (match) => ({
    oldLine: Number(match[1]),
    oldLeft: count(match[2]),
    newLine: Number(match[3]),
    newLeft: count(match[4]),
    header: line,
    index,
  }));

const step = ({ cursor, lines }: HunkScan, raw: string): HunkScan => {
  if (cursor.oldLeft <= 0 && cursor.newLeft <= 0) return { cursor, lines };

  const marker = raw.charAt(0);
  const text = raw.slice(1);

  if (marker === "+") {
    lines.push({ kind: "addition", oldLine: undefined, newLine: cursor.newLine, text });

    return {
      cursor: { ...cursor, newLine: cursor.newLine + 1, newLeft: cursor.newLeft - 1 },
      lines,
    };
  }

  if (marker === "-") {
    lines.push({ kind: "deletion", oldLine: cursor.oldLine, newLine: undefined, text });

    return {
      cursor: { ...cursor, oldLine: cursor.oldLine + 1, oldLeft: cursor.oldLeft - 1 },
      lines,
    };
  }

  lines.push({ kind: "context", oldLine: cursor.oldLine, newLine: cursor.newLine, text });

  return {
    cursor: {
      oldLine: cursor.oldLine + 1,
      newLine: cursor.newLine + 1,
      oldLeft: cursor.oldLeft - 1,
      newLeft: cursor.newLeft - 1,
    },
    lines,
  };
};

const hunkLines = (start: HunkStart, body: ReadonlyArray<string>) =>
  body.filter((raw) => !raw.startsWith("\\")).reduce(step, { cursor: start, lines: [] }).lines;

export const parseReviewPatch = (patch: string): Option.Option<ParsedPatch> => {
  const lines = patch.replace(/\r\n/gu, "\n").split("\n");
  const starts = Array.filterMap(lines, hunkStart);
  const hunks = starts.map(
    (start, at): DiffHunk => ({
      header: start.header,
      oldStart: start.oldLine,
      oldCount: start.oldLeft,
      lines: hunkLines(start, lines.slice(start.index + 1, starts[at + 1]?.index ?? lines.length)),
    }),
  );
  const unreadable = hunks.length === 0 && lines.some((line) => line.startsWith("@@"));

  return unreadable ? Option.none() : Option.some({ hunks });
};

const firstOld = ({ oldStart, oldCount }: DiffHunk) => (oldCount === 0 ? oldStart + 1 : oldStart);

const lastOld = ({ oldStart, oldCount }: DiffHunk) =>
  oldCount === 0 ? oldStart : oldStart + oldCount - 1;

export const hunkGap = (hunks: ReadonlyArray<DiffHunk>, index: number) => {
  const hunk = hunks[index];
  const previous = hunks[index - 1];

  if (hunk === undefined) return 0;
  if (previous === undefined) return Math.max(0, firstOld(hunk) - 1);

  return Math.max(0, firstOld(hunk) - lastOld(previous) - 1);
};

export const diffLineTarget = (line: DiffLine) =>
  line.kind === "deletion"
    ? { side: "deletions" as const, lineNumber: line.oldLine ?? 0 }
    : { side: "additions" as const, lineNumber: line.newLine ?? 0 };

const onSide = (line: DiffLine, side: ReviewLineRange["side"]) =>
  side === "additions" ? line.kind !== "deletion" : line.kind !== "addition";

export const rangeExcerpt = (patch: ParsedPatch, range: ReviewLineRange) =>
  patch.hunks.flatMap((hunk) =>
    hunk.lines.flatMap((line) => {
      const number = range.side === "additions" ? line.newLine : line.oldLine;
      const inRange = number !== undefined && number >= range.startLine && number <= range.endLine;

      return onSide(line, range.side) && inRange ? [line.text] : [];
    }),
  );
