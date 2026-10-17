import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import { conversationTurnState, hasSharePermission } from "@reintersect/zero/helpers";
import { useAgentConversationRead } from "@/hooks/agents/useAgentConversationRead";

type AgentConversationRow = NonNullable<QueryResultType<typeof queries.ai.conversation>>;

interface AgentConversationAccessOptions {
  conversationId: string;
  conversation: AgentConversationRow | undefined;
  ready: boolean;
  myMemberId: string | undefined;
}

export const useAgentConversationAccess = ({
  conversationId,
  conversation,
  ready,
  myMemberId,
}: AgentConversationAccessOptions) => {
  const shareKind =
    (!!conversation?.sharedWithCircles.length && "circle") ||
    (!!conversation?.sharedWithMembers.length && "member") ||
    undefined;
  const isOwner = !!conversation && conversation.memberId === myMemberId;

  useAgentConversationRead({
    conversationId,
    lastRespondedAt: conversation?.lastRespondedAt,
    ready,
    shareKind,
    isOwner,
  });

  const canWrite = !!(
    conversation &&
    myMemberId &&
    (conversation.memberId === myMemberId ||
      conversation.sharedWithMembers.some(
        (share) =>
          share.memberId === myMemberId && hasSharePermission(share.permission, "readWrite"),
      ) ||
      conversation.sharedWithCircles.some((share) =>
        hasSharePermission(share.permission, "readWrite"),
      ))
  );
  const runStartedByMe = !!(
    conversation &&
    myMemberId &&
    (conversationTurnState(conversation).generationRequestedById ?? conversation.memberId) ===
      myMemberId
  );

  return { shareKind, isOwner, canWrite, runStartedByMe };
};
