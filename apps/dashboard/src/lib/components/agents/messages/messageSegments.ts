import type {
  AllParts,
  ChainPart,
  IndexedChainPart,
  PartByType,
} from "$lib/components/agents/parts/types";
import type { ProgressUpdatePart, TaskOutcomePart } from "./executeParts";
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

export const isVisibleTextPart = (part: AllParts): part is PartByType<"text"> & { text: string } =>
  part.type === "text" && part.text.trim().length > 0;

export const isErrorPart = (part: AllParts): part is PartByType<"data-agentError"> =>
  part.type === "data-agentError";

export const isChainPart = (part: AllParts): part is ChainPart => {
  switch (part.type) {
    case "reasoning":
      return part.text.length > 0 || part.state === "streaming";
    case "tool-multiChoice":
    case "tool-createConnection":
    case "tool-COMPOSIO_SEARCH_TOOLS":
    case "tool-COMPOSIO_MULTI_EXECUTE_TOOL":
    case "tool-COMPOSIO_REMOTE_WORKBENCH":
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

const appendChainSegment = (
  segments: AssistantMessageSegment[],
  segment: AssistantChainSegment,
) => {
  const lastSegment = segments.at(-1);

  if (lastSegment?.type !== "chain") {
    segments.push(segment);
    return;
  }

  for (const part of segment.parts) lastSegment.parts.push(part);
  lastSegment.startedAt = lastSegment.startedAt ?? segment.startedAt;
  lastSegment.lastStepIndex = segment.lastStepIndex;
};

export const dropDanglingChainSegment = (segments: AssistantMessageSegment[]) => {
  const lastSegment = segments.at(-1);

  if (lastSegment?.type !== "chain" || lastSegment.parts.length > 0) return segments;

  return segments.slice(0, -1);
};

export const getAssistantMessageSegments = (parts: AllParts[]) => {
  const stepIndexes = getStepIndexes(parts);
  const segments: AssistantMessageSegment[] = [];

  parts.forEach((part, partIndex) => {
    if (isVisibleTextPart(part)) {
      segments.push({ key: `text-${partIndex}`, type: "text", part, partIndex });
      return;
    }

    if (isErrorPart(part)) {
      segments.push({ key: `error-${partIndex}`, type: "error", part, partIndex });
      return;
    }

    if (isProgressUpdatePart(part)) {
      segments.push({ key: `update-${partIndex}`, type: "update", part, partIndex });
      return;
    }

    if (isTaskOutcomePart(part)) {
      segments.push({ key: `outcome-${partIndex}`, type: "outcome", part, partIndex });
      return;
    }

    const stepIndex = stepIndexes[partIndex] ?? 0;

    if (part.type === "step-start") {
      appendChainSegment(segments, {
        key: `chain-${partIndex}`,
        type: "chain",
        parts: [],
        startedAt: part.startedAt,
        firstStepIndex: stepIndex,
        lastStepIndex: stepIndex,
      });
      return;
    }

    if (!isChainPart(part)) return;

    appendChainSegment(segments, {
      key: `chain-${partIndex}`,
      type: "chain",
      parts: [{ part, partIndex }],
      firstStepIndex: stepIndex,
      lastStepIndex: stepIndex,
    });
  });

  return segments;
};
