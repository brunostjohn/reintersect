import type { FileDiffMetadata, Hunk } from "@pierre/diffs";
import type { CodingReviewFileSummary } from "@reintersect/effect/codingReview";
import type {
  ReviewDirectoryNode,
  ReviewFile,
  ReviewLineRange,
  ReviewLineSide,
  ReviewTotals,
  ReviewTreeNode,
  ReviewTreeRow,
} from "./types.ts";
import { parsePatchFiles } from "@pierre/diffs";

const toReviewFile = ({ previousPath, ...summary }: CodingReviewFileSummary): ReviewFile =>
  previousPath === null ? summary : { ...summary, previousPath };

export const reviewFilesFromSummaries = (
  summaries: ReadonlyArray<CodingReviewFileSummary>,
  previous: ReadonlyArray<ReviewFile>,
) => {
  const known = new Map(previous.map((file) => [file.path, file]));
  const unique = new Map(summaries.map((summary) => [summary.path, summary]));

  return [...unique.values()].map((summary) => {
    const before = known.get(summary.path);

    return before?.hash === summary.hash ? before : toReviewFile(summary);
  });
};

export const parseReviewPatch = (patch: string, cacheKey: string): FileDiffMetadata | undefined =>
  parsePatchFiles(patch, cacheKey)
    .flatMap(({ files }) => files)
    .at(-1);

export const reviewTotals = (files: ReadonlyArray<ReviewFile>): ReviewTotals => ({
  files: files.length,
  additions: files.reduce((total, file) => total + file.additions, 0),
  deletions: files.reduce((total, file) => total + file.deletions, 0),
});

export const fileName = (path: string) => path.slice(path.lastIndexOf("/") + 1);

export const directoryName = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf("/")));

interface MutableDirectory {
  readonly name: string;
  readonly path: string;
  readonly directories: Map<string, MutableDirectory>;
  readonly files: ReviewFile[];
}

const emptyDirectory = (name: string, path: string): MutableDirectory => ({
  name,
  path,
  directories: new Map(),
  files: [],
});

const insert = (root: MutableDirectory, file: ReviewFile) => {
  const segments = file.path.split("/").slice(0, -1);
  const parent = segments.reduce((directory, segment) => {
    const path = directory.path === "" ? segment : `${directory.path}/${segment}`;
    const existing = directory.directories.get(segment);

    if (existing !== undefined) return existing;

    const created = emptyDirectory(segment, path);

    directory.directories.set(segment, created);

    return created;
  }, root);

  parent.files.push(file);
};

const compact = (directory: MutableDirectory): ReviewDirectoryNode => {
  const [only] = directory.directories.values();

  if (directory.files.length === 0 && directory.directories.size === 1 && only !== undefined) {
    const child = compact(only);

    return { ...child, name: `${directory.name}/${child.name}` };
  }

  return {
    kind: "directory",
    key: directory.path,
    name: directory.name,
    children: childrenOf(directory),
  };
};

const childrenOf = (directory: MutableDirectory): ReadonlyArray<ReviewTreeNode> => [
  ...[...directory.directories.values()]
    .sort((left, right) => left.name.localeCompare(right.name))
    .map(compact),
  ...directory.files
    .toSorted((left, right) => left.path.localeCompare(right.path))
    .map((file) => ({ kind: "file" as const, key: file.path, name: fileName(file.path), file })),
];

export const reviewTree = (files: ReadonlyArray<ReviewFile>) => {
  const root = emptyDirectory("", "");

  for (const file of files) insert(root, file);

  return childrenOf(root);
};

export const treeFileOrder = (nodes: ReadonlyArray<ReviewTreeNode>): ReadonlyArray<ReviewFile> =>
  nodes.flatMap((node) => (node.kind === "file" ? [node.file] : treeFileOrder(node.children)));

export const flattenReviewTree = (
  nodes: ReadonlyArray<ReviewTreeNode>,
  closed: ReadonlySet<string>,
  depth = 0,
): ReadonlyArray<ReviewTreeRow> =>
  nodes.flatMap((node) => {
    const row = { key: `${node.kind}:${node.key}`, depth, node };

    return node.kind === "directory" && !closed.has(node.key)
      ? [row, ...flattenReviewTree(node.children, closed, depth + 1)]
      : [row];
  });

export const filterReviewFiles = (files: ReadonlyArray<ReviewFile>, query: string) => {
  const needle = query.trim().toLowerCase();

  return needle.length === 0
    ? files
    : files.filter((file) => file.path.toLowerCase().includes(needle));
};

const hunkRange = (hunk: Hunk, side: ReviewLineSide) =>
  side === "additions"
    ? { start: hunk.additionStart, count: hunk.additionCount, index: hunk.additionLineIndex }
    : { start: hunk.deletionStart, count: hunk.deletionCount, index: hunk.deletionLineIndex };

export const lineText = (diff: FileDiffMetadata, side: ReviewLineSide, lineNumber: number) => {
  const lines = side === "additions" ? diff.additionLines : diff.deletionLines;

  if (!diff.isPartial) return lines[lineNumber - 1]?.replace(/\r?\n$/u, "");

  const owner = diff.hunks
    .map((hunk) => hunkRange(hunk, side))
    .find(({ start, count }) => lineNumber >= start && lineNumber < start + count);

  return owner === undefined
    ? undefined
    : lines[owner.index + lineNumber - owner.start]?.replace(/\r?\n$/u, "");
};

export const rangeExcerpt = (diff: FileDiffMetadata, range: ReviewLineRange) =>
  Array.from({ length: range.endLine - range.startLine + 1 }, (_, offset) =>
    lineText(diff, range.side, range.startLine + offset),
  ).filter((line): line is string => line !== undefined);
