import type {
  AllParts,
  ChainPart,
  IndexedChainPart,
  PartByType,
} from "$lib/components/agents/parts/types";
import type { ProgressUpdatePart, TaskOutcomePart } from "./executeParts";
import { startsWithReasoningHeading } from "$lib/components/agents/parts/activity";
import {
  getCodingToolName,
  getCodingToolPart,
  getFileChangeOutput,
  isHiddenCodingTool,
} from "$lib/components/agents/parts/codingActivity";
import { isProgressUpdatePart, isTaskOutcomePart } from "./executeParts";

export interface AssistantTextSegment {
  key: string;
  type: "text";
  part: PartByType<"text">;
  partIndex: number;
}

export interface AssistantChainSegment {
  key: string;
  type: "chain";
  complete: boolean;
  parts: IndexedChainPart[];
  startedAt?: number;
  firstStepIndex: number;
  lastStepIndex: number;
}

export interface AssistantErrorSegment {
  key: string;
  type: "error";
  part: PartByType<"data-agentError">;
  partIndex: number;
}

export interface AssistantUpdateSegment {
  key: string;
  type: "update";
  part: ProgressUpdatePart;
  partIndex: number;
}

export interface AssistantOutcomeSegment {
  key: string;
  type: "outcome";
  part: TaskOutcomePart;
  partIndex: number;
}

export type AssistantMessageSegment =
  | AssistantTextSegment
  | AssistantChainSegment
  | AssistantErrorSegment
  | AssistantUpdateSegment
  | AssistantOutcomeSegment;

const FILE_MUTATION_TOOLS = new Set(["EditFile", "CreateFile", "DeleteFile"]);

const normalizePatch = (patch: string) =>
  patch
    .split("\n")
    .filter((line) => !/^(?:diff --git|index |--- |\+\+\+ )/.test(line))
    .join("\n");

const fileChangeFingerprint = (change: {
  path: string;
  status: string;
  patch: string;
  previousPath?: string;
  beforeHash?: string;
  afterHash?: string;
}) => {
  const contentHash = change.afterHash ?? (change.status === "deleted" ? change.beforeHash : null);

  return [
    change.status,
    change.previousPath ?? "",
    change.path,
    contentHash ?? normalizePatch(change.patch),
  ].join("\0");
};

const dedupeFileChanges = (part: AllParts, seen: Set<string>) => {
  const codingPart = getCodingToolPart(part);

  if (!(codingPart && FILE_MUTATION_TOOLS.has(getCodingToolName(codingPart)))) return part;

  const output = getFileChangeOutput(codingPart);

  if (!output) return part;

  const changes = output.changes.filter((change) => {
    const fingerprint = fileChangeFingerprint(change);

    if (seen.has(fingerprint)) return false;

    seen.add(fingerprint);
    return true;
  });

  if (changes.length === 0) return;
  if (changes.length === output.changes.length) return part;

  return { ...part, output: { ...output, changes } } as AllParts;
};

export const isVisibleTextPart = (part: AllParts): part is PartByType<"text"> & { text: string } =>
  part.type === "text" && part.text.trim().length > 0;

export const isErrorPart = (part: AllParts): part is PartByType<"data-agentError"> =>
  part.type === "data-agentError";

export const isChainPart = (part: AllParts): part is ChainPart => {
  const codingPart = getCodingToolPart(part);

  if (codingPart) return !isHiddenCodingTool(codingPart);

  switch (part.type) {
    case "reasoning":
      return part.text.trim().length > 0 || part.state === "streaming";
    case "tool-multiChoice":
    case "tool-createConnection":
    case "tool-SetTodos":
    case "tool-AddTodo":
    case "tool-MarkTodoDone":
    case "tool-UpdateTodoStatus":
    case "tool-TodoWrite":
    case "tool-SearchConnectorTools":
    case "tool-ExecuteConnectorTools":
    case "tool-ConnectorWorkbench":
    case "tool-ViewAsset":
    case "tool-FindInAsset":
    case "tool-RenderAssetPage":
    case "tool-ViewLink":
    case "tool-FindInLink":
    case "tool-LookupEmoji":
    case "tool-ListEmojis":
      return true;
    default:
      return false;
  }
};

const getStepIndexes = (parts: AllParts[]) => {
  const indexes: number[] = [];

  parts.reduce((started, part) => {
    const next = part.type === "step-start" ? started + 1 : started;

    indexes.push(Math.max(0, next - 1));
    return next;
  }, 0);

  return indexes;
};

const mergeReasoning = (previous: PartByType<"reasoning">, next: PartByType<"reasoning">) => ({
  ...previous,
  text: [previous.text, next.text].filter((text) => text.trim().length > 0).join("\n\n"),
  state: next.state,
  finishedAt: next.finishedAt,
});

const appendChainPart = (segment: AssistantChainSegment, incoming: IndexedChainPart) => {
  const previous = segment.parts.at(-1);
  const previousPart = previous?.part;
  const incomingPart = incoming.part;

  const mergeable =
    previous !== undefined &&
    previousPart?.type === "reasoning" &&
    incomingPart.type === "reasoning" &&
    !startsWithReasoningHeading(previousPart.text) &&
    !startsWithReasoningHeading(incomingPart.text);

  if (!mergeable) {
    segment.parts.push(incoming);
    return;
  }

  segment.parts[segment.parts.length - 1] = {
    part: mergeReasoning(previousPart, incomingPart),
    partIndex: previous.partIndex,
  };
};

const appendChainSegment = (
  segments: AssistantMessageSegment[],
  segment: AssistantChainSegment,
) => {
  const lastSegment = segments.at(-1);

  if (lastSegment?.type !== "chain") {
    segments.push(segment);
    return;
  }

  for (const part of segment.parts) appendChainPart(lastSegment, part);
  lastSegment.startedAt = lastSegment.startedAt ?? segment.startedAt;
  lastSegment.lastStepIndex = segment.lastStepIndex;
};

const completeLastChain = (segments: AssistantMessageSegment[]) => {
  const lastSegment = segments.at(-1);

  if (lastSegment?.type === "chain") lastSegment.complete = true;
};

export const dropDanglingChainSegment = (segments: AssistantMessageSegment[]) => {
  const lastSegment = segments.at(-1);

  if (lastSegment?.type !== "chain" || lastSegment.parts.length > 0) return segments;

  return segments.slice(0, -1);
};

const FIRST_CHAIN_SEGMENT_KEY = "chain-0";

export const withPendingChainSegment = (
  segments: AssistantMessageSegment[],
  startedAt?: number,
): AssistantMessageSegment[] =>
  segments.length > 0
    ? segments
    : [
        {
          key: FIRST_CHAIN_SEGMENT_KEY,
          type: "chain",
          complete: false,
          parts: [],
          startedAt,
          firstStepIndex: 0,
          lastStepIndex: 0,
        },
      ];

export const getAssistantMessageSegments = (parts: AllParts[]) => {
  const stepIndexes = getStepIndexes(parts);
  const segments: AssistantMessageSegment[] = [];
  const seenFileChanges = new Set<string>();

  parts.forEach((part, partIndex) => {
    if (isVisibleTextPart(part)) {
      completeLastChain(segments);
      segments.push({ key: `text-${partIndex}`, type: "text", part, partIndex });
      return;
    }

    if (isErrorPart(part)) {
      completeLastChain(segments);
      segments.push({ key: `error-${partIndex}`, type: "error", part, partIndex });
      return;
    }

    if (isProgressUpdatePart(part)) {
      completeLastChain(segments);
      segments.push({ key: `update-${partIndex}`, type: "update", part, partIndex });
      return;
    }

    if (isTaskOutcomePart(part)) {
      completeLastChain(segments);
      segments.push({ key: `outcome-${partIndex}`, type: "outcome", part, partIndex });
      return;
    }

    const stepIndex = stepIndexes[partIndex] ?? 0;

    if (part.type === "step-start") {
      appendChainSegment(segments, {
        key: `chain-${partIndex}`,
        type: "chain",
        complete: false,
        parts: [],
        startedAt: part.startedAt,
        firstStepIndex: stepIndex,
        lastStepIndex: stepIndex,
      });
      return;
    }

    const visiblePart = dedupeFileChanges(part, seenFileChanges);

    if (!(visiblePart && isChainPart(visiblePart))) return;

    appendChainSegment(segments, {
      key: `chain-${partIndex}`,
      type: "chain",
      complete: false,
      parts: [{ part: visiblePart as ChainPart, partIndex }],
      firstStepIndex: stepIndex,
      lastStepIndex: stepIndex,
    });
  });

  return segments;
};
