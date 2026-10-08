import type { ConversationTask } from "@/components/agents/panel/types";
import { m } from "@reintersect/copy/messages";
import { Array, Option, pipe } from "effect";
import { sentenceCase } from "./activityLabels";

interface LivePartShape {
  readonly type: string;
  readonly state?: string;
  readonly preliminary?: boolean;
}

interface WaitingHoldersOptions {
  readonly turnLive: boolean;
  readonly partOpen: boolean;
  readonly running: readonly ConversationTask[];
}

const HOLD_KINDS: ReadonlySet<string> = new Set(["Monitor", "Subagent"]);

const STREAMED_TYPES: ReadonlySet<string> = new Set(["text", "reasoning"]);

const OPEN_TOOL_STATES: ReadonlySet<string> = new Set([
  "input-streaming",
  "input-available",
  "approval-requested",
  "approval-responded",
]);

const isToolPart = ({ type }: LivePartShape) => type === "dynamic-tool" || type.startsWith("tool-");

const isOpenPart = (part: LivePartShape) => {
  if (part.state === undefined) return false;
  if (STREAMED_TYPES.has(part.type)) return part.state === "streaming";

  return OPEN_TOOL_STATES.has(part.state) || part.preliminary === true;
};

export const livePartOpen = (parts: readonly LivePartShape[]) => Array.some(parts, isOpenPart);

export const betweenSteps = (parts: readonly LivePartShape[]) =>
  pipe(
    Array.filter(parts, (part) => STREAMED_TYPES.has(part.type) || isToolPart(part)),
    Array.last,
    Option.exists((part) => isToolPart(part) && !isOpenPart(part)),
  );

export const waitingHolders = ({ turnLive, partOpen, running }: WaitingHoldersOptions) => {
  if (!turnLive || partOpen) return [];

  return Array.filter(running, ({ kind }) => HOLD_KINDS.has(kind));
};

const holderName = ({ kind, description }: Pick<ConversationTask, "kind" | "description">) => {
  const named = sentenceCase((description ?? "").trim());

  if (kind === "Subagent")
    return named === ""
      ? m.agents_waiting_subagent_unnamed()
      : m.agents_waiting_subagent({ task: named });

  return named === "" ? m.agents_waiting_monitor_unnamed() : named;
};

export const waitingLabel = (holders: readonly ConversationTask[]) =>
  Option.match(Array.head(holders), {
    onNone: () => "",
    onSome: (first) => {
      const holder = holderName(first);
      const count = holders.length - 1;

      return count === 0
        ? m.agents_waiting_for({ holder })
        : m.agents_waiting_for_more({ holder, count });
    },
  });
