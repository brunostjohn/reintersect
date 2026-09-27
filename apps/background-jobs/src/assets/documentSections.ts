import type { PartMeta } from "#assets/partMeta";
import { Array, Option, pipe } from "effect";
import { makePart } from "#assets/derivedPart";
import { decodeXmlEntities, MARKUP_TAG } from "#assets/officeXml";
import { utf8ByteLength } from "#assets/textCap";

const HEADING_MARK = "";

const MARKED_HEADING = /^(\d)(.*)$/su;

const SECTION_HEADING_MAX_LEVEL = 3;

const SECTION_CHUNK_BYTES = 4 * 1024;

export interface DocumentLine {
  readonly text: string;
  readonly level: Option.Option<number>;
}

interface SectionDraft {
  readonly label: string;
  readonly text: string;
  readonly meta?: PartMeta;
}

export const headingMark = (level: string) => `\n${HEADING_MARK}${level}${HEADING_MARK}`;

export const documentLines = (markedText: string) =>
  pipe(
    markedText.replace(MARKUP_TAG, "").split("\n"),
    Array.map((line) =>
      Option.match(Option.fromNullable(MARKED_HEADING.exec(line)), {
        onNone: () => ({ text: decodeXmlEntities(line).trim(), level: Option.none() }),
        onSome: ([, level, text]) => ({
          text: decodeXmlEntities(text).trim(),
          level: Option.filter(
            Option.some(Number(level)),
            (value) => value <= SECTION_HEADING_MAX_LEVEL,
          ),
        }),
      }),
    ),
    Array.filter((line) => line.text.length > 0),
  );

export const documentText = (lines: ReadonlyArray<DocumentLine>) =>
  Array.map(lines, ({ text }) => text).join("\n\n");

const groupByRun = <A>(items: ReadonlyArray<A>, runOf: (item: A, index: number) => number) =>
  pipe(
    Array.map(items, (item, index) => ({ item, run: runOf(item, index) })),
    Array.match({
      onEmpty: () => Array.empty<Array.NonEmptyArray<A>>(),
      onNonEmpty: (runs) =>
        Array.map(
          Array.groupWith(runs, (left, right) => left.run === right.run),
          (group) => Array.map(group, ({ item }) => item),
        ),
    }),
  );

const chunkSections = (lines: ReadonlyArray<string>): ReadonlyArray<SectionDraft> => {
  const offsets = Array.scan(lines, 0, (offset, line) => offset + utf8ByteLength(line) + 1);

  return Array.map(
    groupByRun(lines, (_, index) => Math.floor((offsets[index] ?? 0) / SECTION_CHUNK_BYTES)),
    (chunk, index) => ({ label: `Part ${index + 1}`, text: chunk.join("\n") }),
  );
};

const headedSections = (lines: ReadonlyArray<DocumentLine>) => {
  const sectionIds = Array.drop(
    Array.scan(lines, 0, (id, line) => (Option.isSome(line.level) ? id + 1 : id)),
    1,
  );

  return Array.flatMap(
    groupByRun(lines, (_, index) => sectionIds[index] ?? 0),
    ([heading, ...body]) =>
      Option.match(heading.level, {
        onNone: () => chunkSections(Array.map([heading, ...body], ({ text }) => text)),
        onSome: (level): ReadonlyArray<SectionDraft> => [
          {
            label: heading.text,
            text: Array.map(body, ({ text }) => text).join("\n"),
            meta: { level },
          },
        ],
      }),
  );
};

export const documentSections = (lines: ReadonlyArray<DocumentLine>) => {
  const drafts = Array.some(lines, ({ level }) => Option.isSome(level))
    ? headedSections(lines)
    : chunkSections(Array.map(lines, ({ text }) => text));

  return Array.map(drafts, (draft, index) => makePart({ ...draft, kind: "section", index }));
};
