import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import { isPendingClientToolPart } from "$lib/components/agents/hooks";

interface CanRegenerateOptions {
  message: AgentUIMessage;
  lastAssistantMessageId: string | undefined;
  turnSettled: boolean;
  latestTurnCompacted: boolean;
}

export const canRegenerateMessage = ({
  message,
  lastAssistantMessageId,
  turnSettled,
  latestTurnCompacted,
}: CanRegenerateOptions) =>
  message.id === lastAssistantMessageId &&
  turnSettled &&
  !latestTurnCompacted &&
  !message.parts.some(isPendingClientToolPart);
