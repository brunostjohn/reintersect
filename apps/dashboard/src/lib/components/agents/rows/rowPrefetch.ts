const prefetchedConversationIds = new Set<string>();

export const claimConversationPrefetch = (conversationId: string) => {
  if (prefetchedConversationIds.has(conversationId)) return false;

  prefetchedConversationIds.add(conversationId);
  return true;
};
