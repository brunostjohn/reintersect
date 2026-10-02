import type { CodingToolName, CodingToolPart } from "./codingActivity";
import type { FileChangeEntry } from "./codingFileChanges";
import type { ChainPart, IndexedChainPart } from "./types";
import { m } from "@reintersect/copy/messages";
import { Array } from "effect";
import {
  displayInputPath,
  getCodingToolName,
  getCodingToolPart,
  getCommandOutput,
  getFileChangeOutput,
  getInputQuery,
} from "./codingActivity";
import { isGroupableBrowserStep } from "./codingBrowserActivity";
import { ELLIPSIS } from "./sentence";

export interface GroupedCodingPart {
  part: ChainPart;
  codingPart: CodingToolPart;
  partIndex: number;
}

export interface ChainPartItem {
  kind: "part";
  part: ChainPart;
  partIndex: number;
}

export interface ReadGroupItem {
  kind: "reads";
  partIndex: number;
  parts: GroupedCodingPart[];
}

export interface MutationGroupItem {
  kind: "mutations";
  partIndex: number;
  parts: GroupedCodingPart[];
}

export interface CommandGroupItem {
  kind: "commands";
  partIndex: number;
  parts: GroupedCodingPart[];
}

export interface ExplorationGroupItem {
  kind: "exploration";
  partIndex: number;
  parts: GroupedCodingPart[];
}

export interface BrowserGroupItem {
  kind: "browser";
  partIndex: number;
  parts: GroupedCodingPart[];
}

export type ChainRenderItem =
  | ChainPartItem
  | ReadGroupItem
  | MutationGroupItem
  | ExplorationGroupItem
  | CommandGroupItem
  | BrowserGroupItem;

export interface PooledFileChange {
  change: FileChangeEntry;
  operation: CodingToolName;
  partIndex: number;
}

export interface CountedLabelParts {
  before: string;
  count: number;
  after: string;
}

const EXPLORATION_TOOLS = new Set<CodingToolName>(["ListFiles", "SearchFiles"]);
const MUTATION_TOOLS = new Set<CodingToolName>(["EditFile", "CreateFile", "DeleteFile"]);
const COMMAND_TOOLS = new Set<CodingToolName>(["RunCommand", "StartCommand", "RunCode"]);

const isSettledFailure = (part: CodingToolPart) =>
  part.state === "output-error" || part.state === "output-denied";

const asGroupedPart = (part: ChainPart, partIndex: number): GroupedCodingPart | undefined => {
  const codingPart = getCodingToolPart(part);

  return codingPart ? { part, codingPart, partIndex } : undefined;
};

const groupableRead = (grouped: GroupedCodingPart | undefined) =>
  grouped &&
  getCodingToolName(grouped.codingPart) === "ReadFile" &&
  !isSettledFailure(grouped.codingPart)
    ? grouped
    : undefined;

const groupableMutation = (grouped: GroupedCodingPart | undefined) =>
  grouped &&
  MUTATION_TOOLS.has(getCodingToolName(grouped.codingPart)) &&
  !isSettledFailure(grouped.codingPart)
    ? grouped
    : undefined;

const groupableCommand = (grouped: GroupedCodingPart | undefined) => {
  if (!(grouped && COMMAND_TOOLS.has(getCodingToolName(grouped.codingPart)))) return;
  if (isSettledFailure(grouped.codingPart)) return;

  const output = getCommandOutput(grouped.codingPart);

  return output?.status === "completed" && (output.exitCode ?? 0) === 0 ? grouped : undefined;
};

const groupableBrowser = (grouped: GroupedCodingPart | undefined) =>
  grouped && isGroupableBrowserStep(grouped.codingPart) ? grouped : undefined;

const deferrableExploration = (grouped: GroupedCodingPart | undefined) =>
  grouped && EXPLORATION_TOOLS.has(getCodingToolName(grouped.codingPart)) ? grouped : undefined;

type GroupKind = Exclude<ChainRenderItem["kind"], "part">;

const pushRun = (items: ChainRenderItem[], kind: GroupKind, pending: GroupedCodingPart[]) => {
  const [first] = pending;

  if (pending.length >= 2 && first) {
    items.push({ kind, partIndex: first.partIndex, parts: [...pending] });
  } else if (first) {
    items.push({ kind: "part", part: first.part, partIndex: first.partIndex });
  }

  pending.length = 0;
};

export const groupCodingChainParts = (
  parts: ReadonlyArray<IndexedChainPart>,
): ChainRenderItem[] => {
  const items: ChainRenderItem[] = [];
  const pendingReads: GroupedCodingPart[] = [];
  const deferredExploration: GroupedCodingPart[] = [];
  const pendingExploration: GroupedCodingPart[] = [];
  const pendingMutations: GroupedCodingPart[] = [];
  const pendingCommands: GroupedCodingPart[] = [];
  const pendingBrowser: GroupedCodingPart[] = [];

  const flushCommands = () => pushRun(items, "commands", pendingCommands);
  const flushExploration = () => pushRun(items, "exploration", pendingExploration);
  const flushMutations = () => pushRun(items, "mutations", pendingMutations);
  const flushBrowser = () => pushRun(items, "browser", pendingBrowser);

  const flushReads = () => {
    pushRun(items, "reads", pendingReads);
    pendingExploration.push(...deferredExploration);
    deferredExploration.length = 0;
    flushExploration();
  };

  for (const { part, partIndex } of parts) {
    const grouped = asGroupedPart(part, partIndex);
    const read = groupableRead(grouped);
    const mutation = groupableMutation(grouped);
    const exploration = deferrableExploration(grouped);
    const commandRun = groupableCommand(grouped);
    const browserStep = groupableBrowser(grouped);

    if (browserStep) {
      flushCommands();
      flushReads();
      flushMutations();
      pendingBrowser.push(browserStep);
      continue;
    }

    if (commandRun) {
      flushBrowser();
      flushReads();
      flushMutations();
      pendingCommands.push(commandRun);
      continue;
    }

    if (read) {
      flushBrowser();
      flushCommands();
      flushMutations();
      flushExploration();
      pendingReads.push(read);
      continue;
    }

    if (mutation) {
      flushBrowser();
      flushCommands();
      flushReads();
      pendingMutations.push(mutation);
      continue;
    }

    if (exploration) {
      if (pendingReads.length > 0) {
        deferredExploration.push(exploration);
        continue;
      }

      flushBrowser();
      flushCommands();
      flushMutations();
      pendingExploration.push(exploration);
      continue;
    }

    flushBrowser();
    flushCommands();
    flushReads();
    flushMutations();
    flushExploration();
    items.push({ kind: "part", part, partIndex });
  }

  flushBrowser();
  flushCommands();
  flushReads();
  flushMutations();
  flushExploration();

  return items;
};

const inputPathOf = ({ codingPart }: GroupedCodingPart) => {
  const path = displayInputPath(codingPart);

  return path === undefined ? [] : [path];
};

const isUnsettled = ({ codingPart }: GroupedCodingPart) => codingPart.state !== "output-available";

export const distinctReadPaths = (parts: ReadonlyArray<GroupedCodingPart>) =>
  Array.dedupe(parts.flatMap(inputPathOf));

export const isReadGroupOngoing = (parts: ReadonlyArray<GroupedCodingPart>) =>
  parts.some(isUnsettled);

const countedLabel = ({ before, count, after }: CountedLabelParts) => `${before} ${count} ${after}`;

export const readGroupLabelParts = (parts: ReadonlyArray<GroupedCodingPart>): CountedLabelParts => {
  const count = Math.max(distinctReadPaths(parts).length, 1);
  const noun = m.agents_activity_group_files_unit({ count });
  const ongoing = isReadGroupOngoing(parts);

  return {
    before: ongoing ? m.agents_activity_group_reading() : m.agents_activity_group_read(),
    count,
    after: ongoing ? `${noun}${ELLIPSIS}` : `${noun}.`,
  };
};

export const readGroupLabel = (parts: ReadonlyArray<GroupedCodingPart>) =>
  countedLabel(readGroupLabelParts(parts));

export const pooledFileChanges = (parts: ReadonlyArray<GroupedCodingPart>): PooledFileChange[] =>
  parts.flatMap(({ codingPart, partIndex }) => {
    const output = getFileChangeOutput(codingPart);

    if (!output) return [];

    const operation = getCodingToolName(codingPart);

    return output.changes.map((change) => ({ change, operation, partIndex }));
  });

export const pooledLineTotals = (changes: ReadonlyArray<PooledFileChange>) =>
  changes.reduce(
    (totals, { change }) => ({
      additions: totals.additions + change.additions,
      deletions: totals.deletions + change.deletions,
    }),
    { additions: 0, deletions: 0 },
  );

export const isMutationGroupOngoing = (parts: ReadonlyArray<GroupedCodingPart>) =>
  parts.some(isUnsettled);

export const pendingMutationPaths = (parts: ReadonlyArray<GroupedCodingPart>) =>
  Array.difference(
    Array.dedupe(parts.filter(isUnsettled).flatMap(inputPathOf)),
    pooledFileChanges(parts).map(({ change }) => change.path),
  );

const MUTATION_VERBS = {
  editing: {
    ongoing: m.agents_activity_group_editing(),
    settled: m.agents_activity_group_edited(),
  },
  changing: {
    ongoing: m.agents_activity_group_changing(),
    settled: m.agents_activity_group_changed(),
  },
} as const;

export const mutationGroupLabelParts = (
  parts: ReadonlyArray<GroupedCodingPart>,
): CountedLabelParts => {
  const changes = pooledFileChanges(parts);
  const settledPaths = changes.map(({ change }) => change.path);
  const count = Math.max(Array.dedupe([...settledPaths, ...pendingMutationPaths(parts)]).length, 1);
  const noun = m.agents_activity_group_files_unit({ count });
  const editing = changes.every(({ change }) => change.status === "modified");

  const verbs = editing ? MUTATION_VERBS.editing : MUTATION_VERBS.changing;
  const ongoing = isMutationGroupOngoing(parts);

  return {
    before: ongoing ? verbs.ongoing : verbs.settled,
    count,
    after: ongoing ? `${noun}${ELLIPSIS}` : `${noun}.`,
  };
};

export const mutationGroupLabel = (parts: ReadonlyArray<GroupedCodingPart>) =>
  countedLabel(mutationGroupLabelParts(parts));

const explorationSubjectOf = ({ codingPart }: GroupedCodingPart) => {
  const subject =
    getCodingToolName(codingPart) === "SearchFiles"
      ? getInputQuery(codingPart)
      : displayInputPath(codingPart);

  return subject === undefined ? [] : [subject];
};

export const distinctExplorationSubjects = (parts: ReadonlyArray<GroupedCodingPart>) =>
  Array.dedupe(parts.flatMap(explorationSubjectOf));

export const isExplorationGroupOngoing = (parts: ReadonlyArray<GroupedCodingPart>) =>
  parts.some(isUnsettled);

type ExplorationKind = "search" | "list" | "mixed";

const EXPLORATION_ONGOING = {
  search: `${m.agents_activity_coding_searching_files()}${ELLIPSIS}`,
  list: `${m.agents_activity_group_listing_directories()}${ELLIPSIS}`,
  mixed: `${m.agents_activity_group_exploring_repository()}${ELLIPSIS}`,
} as const;

const EXPLORATION_SETTLED = {
  search: {
    before: m.agents_activity_group_searched_files_for(),
    after: m.agents_activity_group_patterns_unit,
  },
  list: {
    before: m.agents_activity_group_listed(),
    after: m.agents_activity_group_directories_unit,
  },
  mixed: {
    before: m.agents_activity_group_explored(),
    after: m.agents_activity_group_paths_unit,
  },
} as const;

const explorationKind = (parts: ReadonlyArray<GroupedCodingPart>): ExplorationKind => {
  const names = parts.map(({ codingPart }) => getCodingToolName(codingPart));

  if (names.every((name) => name === "SearchFiles")) return "search";

  return names.every((name) => name === "ListFiles") ? "list" : "mixed";
};

export const explorationGroupLabelParts = (parts: ReadonlyArray<GroupedCodingPart>) => {
  if (isExplorationGroupOngoing(parts)) return undefined;

  const count = Math.max(distinctExplorationSubjects(parts).length, 1);
  const settled = EXPLORATION_SETTLED[explorationKind(parts)];

  return { before: settled.before, count, after: settled.after({ count }) };
};

export const explorationGroupLabel = (parts: ReadonlyArray<GroupedCodingPart>) => {
  const counted = explorationGroupLabelParts(parts);

  return counted === undefined
    ? EXPLORATION_ONGOING[explorationKind(parts)]
    : countedLabel(counted);
};

export const commandGroupLabelParts = (
  parts: ReadonlyArray<GroupedCodingPart>,
): CountedLabelParts => {
  const count = parts.length;

  return {
    before: m.agents_activity_group_ran(),
    count,
    after: m.agents_activity_group_commands_unit({ count }),
  };
};

export const commandGroupLabel = (parts: ReadonlyArray<GroupedCodingPart>) =>
  countedLabel(commandGroupLabelParts(parts));
