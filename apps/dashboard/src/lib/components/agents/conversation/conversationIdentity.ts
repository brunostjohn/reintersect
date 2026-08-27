interface ResolveConversationIdOptions {
  routeId: string | undefined;
  createdConversationId: string | undefined;
  id: string | undefined;
}

export const resolveConversationId = ({
  routeId,
  createdConversationId,
  id,
}: ResolveConversationIdOptions) => (routeId === id ? (createdConversationId ?? id) : id);
