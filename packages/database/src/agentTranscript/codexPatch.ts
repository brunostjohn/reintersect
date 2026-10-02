import type {
  CodexFileChange,
  CodexFileChangeEvent,
  CodexPatchFile,
  CodexPatchSection,
} from "#agentTranscript/types";
import { Array, Match, Option, pipe, Schema } from "effect";
import { diffLineStats } from "#agentTranscript/diffStats";

type Coverage = readonly [event: CodexFileChangeEvent, path: string];

const CodexPatchOperation = Schema.Literal("Add", "Delete", "Update");

const CodexFileChangeInput = Schema.Struct({
  event: Schema.Literal("create", "modify", "delete"),
  path: Schema.String,
});

const SECTION_HEADER = /^\*\*\* (\w+) File: (.+)$/u;

const MOVE_HEADER = /^\*\*\* Move to: (.+)$/u;

const ENVELOPE_MARKER = /^\*\*\* (?:Begin Patch|End Patch|End of File)\s*$/u;

const LEADING_DOT_SEGMENT = /^\.\//u;

const COVERAGE_PREFIX = "patch:";

const bodyLines = (body: ReadonlyArray<string>) => {
  const lines = Array.filter(
    body,
    (line) => !(MOVE_HEADER.test(line) || ENVELOPE_MARKER.test(line)),
  );
  const lastContent = Array.findLastIndex(lines, (line) => line.trim() !== "");

  return Option.match(lastContent, {
    onNone: (): string[] => [],
    onSome: (index) => Array.map(lines.slice(0, index + 1), (line) => (line === "" ? " " : line)),
  });
};

const movePathOf = (body: ReadonlyArray<string>) =>
  pipe(
    Array.findFirst(body, (line) => MOVE_HEADER.test(line)),
    Option.flatMapNullable((line) => MOVE_HEADER.exec(line)?.[1]?.trim()),
    Option.match({ onNone: () => ({}), onSome: (movePath) => ({ movePath }) }),
  );

const toSection = ([header = "", ...body]: ReadonlyArray<string>) =>
  pipe(
    Option.fromNullable(SECTION_HEADER.exec(header)),
    Option.flatMap(([, operation, path = ""]) =>
      Option.map(
        Schema.decodeUnknownOption(CodexPatchOperation)(operation),
        (decoded): CodexPatchSection => ({
          operation: decoded,
          path: path.trim(),
          ...movePathOf(body),
          lines: bodyLines(body),
        }),
      ),
    ),
  );

export const codexPatchSections = (envelope: string) => {
  const lines = envelope.split(/\r?\n/u);
  const starts = Array.filterMap(lines, (line, index) =>
    SECTION_HEADER.test(line) ? Option.some(index) : Option.none(),
  );

  return Array.filterMap(starts, (start, index) =>
    toSection(lines.slice(start, starts[index + 1] ?? lines.length)),
  );
};

export const parseCodexPatch = (envelope: string) =>
  Array.map(
    codexPatchSections(envelope),
    ({ lines, ...section }): CodexPatchFile => ({ ...section, ...diffLineStats(lines) }),
  );

const sectionCoverage = ({ operation, path, movePath }: CodexPatchSection) =>
  Match.value(operation).pipe(
    Match.when("Add", (): ReadonlyArray<Coverage> => [["create", path]]),
    Match.when("Delete", (): ReadonlyArray<Coverage> => [["delete", path]]),
    Match.when(
      "Update",
      (): ReadonlyArray<Coverage> =>
        movePath === undefined
          ? [["modify", path]]
          : [
              ["modify", path],
              ["delete", path],
              ["modify", movePath],
              ["create", movePath],
            ],
    ),
    Match.exhaustive,
  );

const withoutDotSegment = (path: string) => path.replace(LEADING_DOT_SEGMENT, "");

const coverageKey = ([event, path]: Coverage) =>
  `${COVERAGE_PREFIX}${event}:${withoutDotSegment(path)}`;

export const codexPatchCoverageKeys = (envelope: string) =>
  Array.dedupe(
    Array.map(Array.flatMap(codexPatchSections(envelope), sectionCoverage), coverageKey),
  );

export const codexFileChangeOf = (input: unknown) =>
  Schema.decodeUnknownOption(CodexFileChangeInput)(input);

const samePath = (left: string, right: string) =>
  left === right || left.endsWith(`/${right}`) || right.endsWith(`/${left}`);

export const coversFileChange = (key: string, { event, path }: CodexFileChange) => {
  const prefix = `${COVERAGE_PREFIX}${event}:`;

  return key.startsWith(prefix) && samePath(key.slice(prefix.length), withoutDotSegment(path));
};
