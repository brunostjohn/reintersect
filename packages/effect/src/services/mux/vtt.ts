import { Array, Option, pipe, String } from "effect";

export interface MuxTranscriptCue {
  readonly startMs: number;
  readonly endMs: number;
  readonly text: string;
}

const LINE_BREAK_PATTERN = /\r\n|\r|\n/u;
const BLOCK_SEPARATOR_PATTERN = /\n{2,}/u;
const METADATA_BLOCK_PATTERN = /^(?:WEBVTT|NOTE|STYLE|REGION)(?:[ \t]|$)/u;
const TIMING_PATTERN = /^(\S+)[ \t]+-->[ \t]+(\S+)(?:[ \t].*)?$/u;
const TIMESTAMP_PATTERN = /^(?:(\d+):)?([0-5]\d):([0-5]\d)\.(\d+)$/u;
const TAG_PATTERN = /<[^>]*>/gu;
const ENTITY_PATTERN = /&(amp|lt|gt|quot|#39|nbsp);/gu;
const WHITESPACE_PATTERN = /\s+/gu;

const ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  "#39": "'",
  nbsp: " ",
};

const parseTimestamp = (value: string) =>
  pipe(
    value,
    String.match(TIMESTAMP_PATTERN),
    Option.map(([, hours = "0", minutes = "0", seconds = "0", fraction = "0"]) => {
      const wholeSeconds = (Number(hours) * 60 + Number(minutes)) * 60 + Number(seconds);

      return wholeSeconds * 1000 + Math.round(Number(`0.${fraction}`) * 1000);
    }),
  );

const parseTiming = (line: string) =>
  pipe(
    line,
    String.match(TIMING_PATTERN),
    Option.flatMap(([, start = "", end = ""]) =>
      Option.all({ startMs: parseTimestamp(start), endMs: parseTimestamp(end) }),
    ),
    Option.filter(({ startMs, endMs }) => endMs >= startMs),
  );

const cleanPayload = (lines: ReadonlyArray<string>) =>
  Array.join(lines, " ")
    .replace(TAG_PATTERN, "")
    .replace(ENTITY_PATTERN, (entity, name: string) => ENTITIES[name] ?? entity)
    .replace(WHITESPACE_PATTERN, " ")
    .trim();

const parseCue = (lines: ReadonlyArray<string>) =>
  pipe(
    Array.findFirstIndex(Array.take(lines, 2), String.includes("-->")),
    Option.flatMap((timingIndex) =>
      Option.all({
        timing: Option.flatMap(Array.get(lines, timingIndex), parseTiming),
        text: Option.liftPredicate(
          cleanPayload(Array.drop(lines, timingIndex + 1)),
          String.isNonEmpty,
        ),
      }),
    ),
    Option.map(({ timing, text }): MuxTranscriptCue => ({ ...timing, text })),
  );

const parseBlock = (block: string) =>
  pipe(
    Array.filter(String.split(block, "\n"), String.isNonEmpty),
    Option.liftPredicate((lines) =>
      Option.exists(Array.head(lines), (line) => !METADATA_BLOCK_PATTERN.test(line)),
    ),
    Option.flatMap(parseCue),
  );

export const parseWebVtt = (body: string) =>
  pipe(
    String.split(body.replace(/^\uFEFF/u, ""), LINE_BREAK_PATTERN),
    Array.map(String.trimEnd),
    Array.join("\n"),
    String.split(BLOCK_SEPARATOR_PATTERN),
    Array.filterMap(parseBlock),
  );
