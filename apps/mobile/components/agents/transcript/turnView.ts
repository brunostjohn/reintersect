import type { AgentTurnContext } from "@/components/agents/types";
import type { TurnEntry } from "@/lib/agents/transcriptEntries";
import type { AgentEvent } from "@/lib/agents/types";
import { AGENT_CAPABILITIES } from "@reintersect/effect/schema";
import { Array, Option } from "effect";
import { turnStartedAt } from "@/components/agents/chain/chainFacts";
import { turnMessageOf, turnSegmentsOf } from "@/lib/agents/agentTurn";
import { turnHasContent } from "@/lib/agents/turnState";

export interface ChainContext {
  readonly summaries: ReadonlyMap<string, unknown>;
  readonly firstKey: string | undefined;
  readonly startedAt: number | undefined;
}

const canActOn = (turn: AgentTurnContext, messageId: string) =>
  turn.canWrite &&
  !turn.isGenerating &&
  !turn.latestTurnCompacted &&
  !turn.pendingClientTool &&
  messageId === turn.lastAssistantMessageId;

export const turnViewOf = (entry: TurnEntry<AgentEvent>, turn: AgentTurnContext) => {
  const { messageId } = entry;
  const message = turnMessageOf(entry);
  const live = turn.liveById.get(messageId);
  const segments = turnSegmentsOf({ entry, live, anchors: turn.anchorsFor(messageId) });
  const attachments = message?.attachments ?? [];
  const latest = message === undefined || messageId === turn.lastAssistantMessageId;
  const working = turn.isGenerating && latest;
  const canAct = canActOn(turn, messageId);
  const chain = {
    summaries: new Map(
      Array.filterMap(entry.segments, ({ assistantSegment }) =>
        Option.map(
          Option.fromNullable(assistantSegment),
          ({ id, summary }) => [id, summary] as const,
        ),
      ),
    ),
    firstKey: segments.find(({ kind }) => kind === "chain")?.key,
    startedAt: turnStartedAt(message?.message, live),
  };

  return {
    entry,
    messageId,
    message,
    live,
    segments,
    attachments,
    chain,
    working,
    canAct,
    streaming: turn.streaming && live !== undefined,
    visible: turnHasContent(segments, attachments.length),
    showEnd: attachments.length > 0 || (!turn.readOnly && (working || message !== undefined)),
    onRegenerate:
      canAct && !turn.retryPending && AGENT_CAPABILITIES[turn.conversationType].regenerate
        ? () => turn.onRegenerate(messageId)
        : undefined,
    onContinue: canAct ? () => turn.onContinue(messageId) : undefined,
  };
};

export type TurnView = ReturnType<typeof turnViewOf>;
