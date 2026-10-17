import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { AgentTurnContext } from "@/components/agents/types";
import type { LiveAnchor } from "@/lib/agents/liveParts";
import { useCallback, useLayoutEffect, useMemo, useRef } from "react";

const NO_LIVE: ReadonlyMap<string, AgentUIMessage> = new Map();
const NO_ANCHORS: readonly LiveAnchor[] = [];
const noAnchors = () => NO_ANCHORS;

type SaveEditedMessage = AgentTurnContext["onSaveEditedMessage"];

export const useRowTurn = (turn: AgentTurnContext): AgentTurnContext => {
  const latest = useRef(turn);

  useLayoutEffect(() => {
    latest.current = turn;
  });

  const onRegenerate = useCallback((id: string) => latest.current.onRegenerate(id), []);
  const onContinue = useCallback((id: string) => latest.current.onContinue(id), []);
  const onSaveEditedMessage = useCallback<SaveEditedMessage>(
    (...args) => latest.current.onSaveEditedMessage(...args),
    [],
  );
  const stop = useCallback(() => latest.current.onStop?.(), []);
  const {
    conversationId,
    conversationType,
    streaming,
    myMemberId,
    canWrite,
    isGenerating,
    latestTurnCompacted,
    lastUserEventId,
    lastAssistantMessageId,
    reactionsEnabled,
    showAuthors,
    pendingClientTool,
    retryPending,
    readOnly,
  } = turn;
  const stoppable = turn.onStop !== undefined;

  return useMemo(
    () => ({
      conversationId,
      conversationType,
      liveById: NO_LIVE,
      anchorsFor: noAnchors,
      streaming,
      myMemberId,
      canWrite,
      isGenerating,
      latestTurnCompacted,
      lastUserEventId,
      lastAssistantMessageId,
      reactionsEnabled,
      showAuthors,
      pendingClientTool,
      retryPending,
      readOnly,
      onStop: stoppable ? stop : undefined,
      onRegenerate,
      onContinue,
      onSaveEditedMessage,
    }),
    [
      conversationId,
      conversationType,
      streaming,
      myMemberId,
      canWrite,
      isGenerating,
      latestTurnCompacted,
      lastUserEventId,
      lastAssistantMessageId,
      reactionsEnabled,
      showAuthors,
      pendingClientTool,
      retryPending,
      readOnly,
      stoppable,
      stop,
      onRegenerate,
      onContinue,
      onSaveEditedMessage,
    ],
  );
};
