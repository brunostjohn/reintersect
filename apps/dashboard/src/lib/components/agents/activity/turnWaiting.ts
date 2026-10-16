import type { AgentTaskKind } from "@reintersect/database/browser";
import type { LivePart, LiveSegmentRow } from "$lib/components/agents/live";
import type { TurnView } from "$lib/components/agents/turns";
import type { ConversationTask } from "./types";
import { m } from "@reintersect/copy/messages";
import { harnessToolName } from "@reintersect/database/agentTranscript";
import { Array, Option, Order, pipe } from "effect";
import { sentenceCase } from "$lib/components/agents/harness/harnessStepActivity";
import { runningTasks } from "./conversationTasks";

interface TurnWaitingOptions {
  readonly turnLive: boolean;
  readonly partOpen: (holders: ReadonlyArray<ConversationTask>) => boolean;
  readonly tasks: ReadonlyArray<ConversationTask>;
}

interface TurnPartsOptions {
  readonly turn: Pick<TurnView, "messageId" | "summary" | "liveItems">;
  readonly tailRows: ReadonlyArray<LiveSegmentRow>;
}

interface IndexedPart {
  readonly index: number;
  readonly part: LivePart;
}

const HOLD_KINDS: ReadonlySet<AgentTaskKind> = new Set<AgentTaskKind>(["Monitor", "Subagent"]);

const STREAMED_TYPES: ReadonlySet<string> = new Set(["text", "reasoning"]);

const OPEN_TOOL_STATES: ReadonlySet<string> = new Set([
  "input-streaming",
  "input-available",
  "approval-requested",
  "approval-responded",
]);

const byPartIndex = Order.mapInput(Order.number, ({ index }: IndexedPart) => index);

const isPreliminary = (part: LivePart) => "preliminary" in part && part.preliminary === true;

const isToolPart = ({ type }: LivePart) => type === "dynamic-tool" || type.startsWith("tool-");

const isOpenPart = (part: LivePart) => {
  const state = "state" in part ? part.state : undefined;

  if (state === undefined) return false;
  if (STREAMED_TYPES.has(part.type)) return state === "streaming";

  return OPEN_TOOL_STATES.has(state) || isPreliminary(part);
};

const liveTurnParts = ({ turn, tailRows }: TurnPartsOptions) => {
  const segments = Array.filterMap(tailRows, ({ assistantSegment }) =>
    assistantSegment.assistantMessageId === turn.messageId
      ? Option.some(assistantSegment)
      : Option.none(),
  );
  const lastSegment = turn.summary?.lastSegment;
  const chainAnchors = Array.dedupe([
    ...(lastSegment?.kind === "chain" ? [lastSegment.anchor] : []),
    ...Array.filterMap(segments, ({ kind, anchor }) =>
      kind === "chain" ? Option.some(anchor) : Option.none(),
    ),
  ]);

  return [
    ...Array.flatMap(chainAnchors, (anchor) =>
      Array.map(
        turn.liveItems(anchor),
        ({ partIndex, part }): IndexedPart => ({
          index: partIndex,
          part,
        }),
      ),
    ),
    ...Array.filterMap(segments, ({ anchor, part }) =>
      Option.map(
        Option.fromNullable(part),
        (present): IndexedPart => ({
          index: anchor,
          part: present,
        }),
      ),
    ),
  ];
};

export const turnPartOpen = (
  options: TurnPartsOptions,
  holders: ReadonlyArray<ConversationTask> = [],
) => {
  const runningHolders = Array.filter(
    holders,
    ({ kind, state }) => state === "Running" && HOLD_KINDS.has(kind),
  );

  return Array.some(liveTurnParts(options), ({ part }) => {
    if (!isOpenPart(part)) return false;
    if (!("state" in part) || part.state !== "input-available" || isPreliminary(part)) return true;

    const tracked =
      "toolCallId" in part &&
      runningHolders.some(
        (holder) => holder.toolCallId !== null && holder.toolCallId === part.toolCallId,
      );
    const awaitingSubagent =
      Option.contains(harnessToolName(part), "wait_agent") &&
      runningHolders.some(({ kind }) => kind === "Subagent");

    return !(tracked || awaitingSubagent);
  });
};

export const turnBetweenSteps = (options: TurnPartsOptions) => {
  const lastSegment = options.turn.summary?.lastSegment;
  const repliedAt = lastSegment?.kind === "text" ? lastSegment.anchor : -1;

  return pipe(
    Array.filter(
      liveTurnParts(options),
      ({ part }) => STREAMED_TYPES.has(part.type) || isToolPart(part),
    ),
    Array.sort(byPartIndex),
    Array.last,
    Option.exists(({ index, part }) => index > repliedAt && isToolPart(part) && !isOpenPart(part)),
  );
};

export const turnWaitingHolders = ({ turnLive, partOpen, tasks }: TurnWaitingOptions) => {
  if (!turnLive) return [];

  const holders = Array.filter(runningTasks(tasks), ({ kind }) => HOLD_KINDS.has(kind));

  return holders.length === 0 || partOpen(holders) ? [] : holders;
};

const holderName = ({ kind, description }: Pick<ConversationTask, "kind" | "description">) => {
  const named = sentenceCase(description.trim());

  if (kind === "Subagent") {
    return named === ""
      ? m.agents_waiting_subagent_unnamed()
      : m.agents_waiting_subagent({ task: named });
  }

  return named === "" ? m.agents_waiting_monitor_unnamed() : named;
};

export const waitingLabel = (holders: ReadonlyArray<ConversationTask>) =>
  pipe(
    Array.head(holders),
    Option.map((first) => {
      const holder = holderName(first);
      const count = holders.length - 1;

      return count === 0
        ? m.agents_waiting_for({ holder })
        : m.agents_waiting_for_more({ holder, count });
    }),
    Option.getOrElse(() => ""),
  );
