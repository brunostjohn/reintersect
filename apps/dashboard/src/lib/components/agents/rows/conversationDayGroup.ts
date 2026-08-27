import { getDayGroupLabel, getDayKey } from "$lib/components/dateGrouping";

interface ConversationDayFacts {
  lastMessageAt: number;
}

export const conversationDayGroupLabel = (
  conversation: ConversationDayFacts,
  previousConversation?: ConversationDayFacts | null,
) => {
  if (previousConversation === null) return undefined;

  const currentDayKey = getDayKey(conversation.lastMessageAt);
  const previousDayKey = previousConversation
    ? getDayKey(previousConversation.lastMessageAt)
    : undefined;
  if (previousDayKey === currentDayKey) return undefined;

  return getDayGroupLabel(currentDayKey, conversation.lastMessageAt);
};
