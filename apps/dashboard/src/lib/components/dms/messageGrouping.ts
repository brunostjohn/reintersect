export const MESSAGE_GROUPING_WINDOW_MS = 300_000;

interface MessageGroupingCandidate {
  createdAt: number;
  fromMemberId: string;
}

interface MessagesShareGroupOptions {
  earlierMessage: MessageGroupingCandidate;
  laterMessage: MessageGroupingCandidate;
}

export const messagesShareGroup = ({ earlierMessage, laterMessage }: MessagesShareGroupOptions) => {
  const elapsed = laterMessage.createdAt - earlierMessage.createdAt;

  return (
    earlierMessage.fromMemberId === laterMessage.fromMemberId &&
    elapsed >= 0 &&
    elapsed <= MESSAGE_GROUPING_WINDOW_MS
  );
};
