interface CanRegenerateOptions {
  messageId: string;
  lastAssistantMessageId: string | undefined;
  isAwaitingUser: boolean;
  turnSettled: boolean;
  latestTurnCompacted: boolean;
}

export const canRegenerateMessage = ({
  messageId,
  lastAssistantMessageId,
  isAwaitingUser,
  turnSettled,
  latestTurnCompacted,
}: CanRegenerateOptions) =>
  messageId === lastAssistantMessageId && turnSettled && !latestTurnCompacted && !isAwaitingUser;
