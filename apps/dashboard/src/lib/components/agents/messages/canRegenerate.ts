import type { AgentCapabilities } from "@reintersect/effect/schema";

interface CanRetryOptions {
  messageId: string;
  lastAssistantMessageId: string | undefined;
  isAwaitingUser: boolean;
  turnSettled: boolean;
  latestTurnCompacted: boolean;
}

interface CanRegenerateOptions extends CanRetryOptions {
  capabilities: AgentCapabilities;
}

export const canRetryMessage = ({
  messageId,
  lastAssistantMessageId,
  isAwaitingUser,
  turnSettled,
  latestTurnCompacted,
}: CanRetryOptions) =>
  messageId === lastAssistantMessageId && turnSettled && !latestTurnCompacted && !isAwaitingUser;

export const canRegenerateMessage = ({ capabilities, ...options }: CanRegenerateOptions) =>
  capabilities.regenerate && canRetryMessage(options);
