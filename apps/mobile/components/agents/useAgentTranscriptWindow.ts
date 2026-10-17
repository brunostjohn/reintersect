import { useQuery } from "@reintersect/database/zero/react";
import {
  AGENT_CONVERSATION_EVENTS_PAGE_SIZE,
  getAgentConversationEventPageQuery,
  queries,
} from "@reintersect/zero";
import { useState } from "react";

const TARGET_PAGE_SIZE = 30;

export interface AgentTranscriptWindowOptions {
  conversationId: string;
  messageId: string | undefined;
}

export const useAgentTranscriptWindow = ({
  conversationId,
  messageId,
}: AgentTranscriptWindowOptions) => {
  const [historyLimit, setHistoryLimit] = useState(AGENT_CONVERSATION_EVENTS_PAGE_SIZE);
  const [beforeLimit, setBeforeLimit] = useState(TARGET_PAGE_SIZE);
  const [afterLimit, setAfterLimit] = useState(TARGET_PAGE_SIZE);
  const [events, eventsDetails] = useQuery(
    conversationId
      ? getAgentConversationEventPageQuery({
          conversationId,
          dir: "backward",
          limit: historyLimit,
          start: null,
        })
      : undefined,
  );
  const [targetEvent, targetDetails] = useQuery(
    conversationId && messageId
      ? queries.ai.conversationEventByMessageId({ conversationId, messageId })
      : undefined,
  );
  const anchor = targetEvent ? { id: targetEvent.id, sortPath: targetEvent.sortPath } : undefined;
  const [beforePage, beforeDetails] = useQuery(
    conversationId && anchor
      ? getAgentConversationEventPageQuery({
          conversationId,
          dir: "backward",
          limit: beforeLimit,
          start: anchor,
        })
      : undefined,
  );
  const [afterPage, afterDetails] = useQuery(
    conversationId && anchor
      ? getAgentConversationEventPageQuery({
          conversationId,
          dir: "forward",
          limit: afterLimit,
          start: anchor,
        })
      : undefined,
  );
  const historyCount = events?.length ?? 0;
  const beforeCount = beforePage?.length ?? 0;
  const afterCount = afterPage?.length ?? 0;
  const latestIds = new Set((events ?? []).map((event) => event.id));
  const gapAfterEventId =
    afterPage !== undefined &&
    afterCount >= afterLimit &&
    !afterPage.some((event) => latestIds.has(event.id))
      ? afterPage.at(-1)?.id
      : undefined;
  const anchored = anchor !== undefined;

  return {
    events,
    eventsDetails,
    targetEvent,
    targetMissing: !!messageId && targetDetails?.type === "complete" && !targetEvent,
    targetPage: [...(beforePage ?? []), ...(afterPage ?? [])],
    hasOlder: anchored ? beforeCount >= beforeLimit : historyCount >= historyLimit,
    olderRequested: anchored
      ? beforeLimit > TARGET_PAGE_SIZE
      : historyLimit > AGENT_CONVERSATION_EVENTS_PAGE_SIZE,
    olderPending: anchored
      ? beforeDetails?.type === "unknown" && beforeCount > 0
      : eventsDetails?.type === "unknown" && historyCount > 0,
    newerPending: afterDetails?.type === "unknown" && afterCount > 0,
    gapAfterEventId,
    loadOlder: () =>
      anchored
        ? setBeforeLimit(beforeCount + TARGET_PAGE_SIZE)
        : setHistoryLimit(historyCount + AGENT_CONVERSATION_EVENTS_PAGE_SIZE),
    loadNewer: () => setAfterLimit(afterCount + TARGET_PAGE_SIZE),
  };
};

export type AgentTranscriptWindow = ReturnType<typeof useAgentTranscriptWindow>;
