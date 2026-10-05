import type {
  CodexPatchFile,
  CodexPatchOperation,
  CodexPatchSection,
  StructuredPatchHunk,
} from "@reintersect/database/agentTranscript";
import type { FileChangeStatus } from "$lib/components/agents/parts/codingActivity";
import type {
  FileChange,
  FileChangeEntry,
  FileChangePreview,
} from "$lib/components/agents/parts/codingFileChanges";
import { contentLines, diffLineStats } from "@reintersect/database/agentTranscript";
import { Array, Match, Option } from "effect";

type HunkRange = Omit<StructuredPatchHunk, "lines">;

interface PatchHeaderOptions {
  readonly path: string;
  readonly previousPath?: string;
  readonly status: FileChangeStatus;
}

interface StructuredPatchOptions extends PatchHeaderOptions {
  readonly hunks: ReadonlyArray<StructuredPatchHunk>;
}

interface SnippetOptions extends PatchHeaderOptions {
  readonly lines: ReadonlyArray<string>;
}

interface ReplacementOptions extends PatchHeaderOptions {
  readonly before: string;
  readonly after: string;
}

interface CreatedFileOptions {
  readonly path: string;
  readonly lines: ReadonlyArray<string>;
}

interface PatchedChangeOptions extends PatchHeaderOptions {
  readonly hunks: ReadonlyArray<string>;
  readonly lines: ReadonlyArray<string>;
  readonly snippet?: boolean;
}

interface ChangeStatsOptions extends PatchHeaderOptions {
  readonly additions: number;
  readonly deletions: number;
}

interface CodexChangeSource {
  readonly operation: CodexPatchOperation;
  readonly path: string;
  readonly movePath?: string;
}

const HUNK_MARKER = "@@";

const hunkHeader = ({ oldStart, oldLines, newStart, newLines }: HunkRange) =>
  `${HUNK_MARKER} -${oldStart},${oldLines} +${newStart},${newLines} ${HUNK_MARKER}`;

const patchHeader = ({ path, previousPath, status }: PatchHeaderOptions) => {
  const before = previousPath ?? path;

  return [
    // i18n-ignore: unified diff header, not copy
    `diff --git a/${before} b/${path}`,
    status === "created" ? "--- /dev/null" : `--- a/${before}`,
    // i18n-ignore: unified diff header, not copy
    status === "deleted" ? "+++ /dev/null" : `+++ b/${path}`,
  ];
};

const changeHeader = ({ path, status, previousPath }: PatchHeaderOptions) => ({
  path,
  status,
  ...(previousPath === undefined ? {} : { previousPath }),
});

const patchedChange = ({ hunks, lines, snippet, ...header }: PatchedChangeOptions): FileChange => ({
  ...changeHeader(header),
  patch: hunks.length === 0 ? "" : [...patchHeader(header), ...hunks].join("\n"),
  binary: false,
  ...diffLineStats(lines),
  ...(snippet === true ? { snippet } : {}),
});

export const previewChange = ({
  additions,
  deletions,
  ...header
}: ChangeStatsOptions): FileChangePreview => ({
  ...changeHeader(header),
  binary: false,
  additions,
  deletions,
  hasHunks: additions + deletions > 0,
});

export const pathOnlyChange = (header: PatchHeaderOptions) =>
  patchedChange({ ...header, hunks: [], lines: [] });

export const structuredPatchChange = ({ hunks, ...header }: StructuredPatchOptions) =>
  patchedChange({
    ...header,
    hunks: Array.flatMap(hunks, (hunk) => [hunkHeader(hunk), ...hunk.lines]),
    lines: Array.flatMap(hunks, ({ lines }) => lines),
  });

export const createdFileChange = ({ path, lines: content }: CreatedFileOptions) => {
  const lines = Array.map(content, (line) => `+${line}`);
  const range = { oldStart: 0, oldLines: 0, newStart: 1, newLines: lines.length };

  return patchedChange({
    path,
    status: "created",
    hunks: lines.length === 0 ? [] : [hunkHeader(range), ...lines],
    lines,
  });
};

const hunkBodies = (lines: ReadonlyArray<string>) => {
  const markers = Array.filterMap(lines, (line, index) =>
    line.startsWith(HUNK_MARKER) ? Option.some(index) : Option.none(),
  );
  const starts = [0, ...Array.map(markers, (index) => index + 1)];
  const ends = [...markers, lines.length];

  return Array.filter(
    Array.zipWith(starts, ends, (start, end) => lines.slice(start, end)),
    Array.isNonEmptyReadonlyArray,
  );
};

const snippetHunk = (lines: ReadonlyArray<string>) => [
  hunkHeader({
    oldStart: 1,
    oldLines: Array.filter(lines, (line) => !line.startsWith("+")).length,
    newStart: 1,
    newLines: Array.filter(lines, (line) => !line.startsWith("-")).length,
  }),
  ...lines,
];

const snippetChange = ({ lines, ...header }: SnippetOptions) => {
  const bodies = hunkBodies(lines);

  return patchedChange({
    ...header,
    hunks: Array.flatMap(bodies, snippetHunk),
    lines: Array.flatten(bodies),
    snippet: bodies.length > 0,
  });
};

export const replacementChange = ({ before, after, ...header }: ReplacementOptions) =>
  snippetChange({
    ...header,
    lines: [
      ...Array.map(contentLines(before), (line) => `-${line}`),
      ...Array.map(contentLines(after), (line) => `+${line}`),
    ],
  });

const codexChangeHeader = ({ operation, path, movePath }: CodexChangeSource) =>
  Match.value(operation).pipe(
    Match.when("Add", (): PatchHeaderOptions => ({ path, status: "created" })),
    Match.when("Delete", (): PatchHeaderOptions => ({ path, status: "deleted" })),
    Match.when(
      "Update",
      (): PatchHeaderOptions =>
        movePath === undefined
          ? { path, status: "modified" }
          : { path: movePath, previousPath: path, status: "renamed" },
    ),
    Match.exhaustive,
  );

const addedLines = (lines: ReadonlyArray<string>) =>
  Array.filterMap(lines, (line) =>
    line.startsWith("+") ? Option.some(line.slice(1)) : Option.none(),
  );

export const codexSectionChange = (section: CodexPatchSection) =>
  Match.value(section.operation).pipe(
    Match.when("Add", () =>
      createdFileChange({ path: section.path, lines: addedLines(section.lines) }),
    ),
    Match.when("Delete", () => pathOnlyChange(codexChangeHeader(section))),
    Match.when("Update", () =>
      snippetChange({ ...codexChangeHeader(section), lines: section.lines }),
    ),
    Match.exhaustive,
  );

export const codexFileChange = ({ additions, deletions, ...file }: CodexPatchFile) =>
  previewChange({ ...codexChangeHeader(file), additions, deletions });

export const summarizeChanges = (changes: ReadonlyArray<FileChangeEntry>) => {
  const additions = Array.reduce(changes, 0, (total, change) => total + (change.additions ?? 0));
  const deletions = Array.reduce(changes, 0, (total, change) => total + (change.deletions ?? 0));

  return `+${additions} -${deletions}`;
};
