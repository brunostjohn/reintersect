import type { ConversationEventReply } from "./types";
import { isOwnedBy } from "$lib/identity/actorIdentity";

interface ReplyPermissionsOptions {
  reply: Pick<ConversationEventReply, "authorId" | "author" | "triggeredByMemberId">;
  memberId: string | null | undefined;
  isCircleAdmin: boolean;
}

export const replyPermissions = ({ reply, memberId, isCircleAdmin }: ReplyPermissionsOptions) => {
  const isAgentReply = reply.author?.kind === "agent";
  const isAuthor = isOwnedBy(reply.authorId, memberId);
  const isTrigger = isOwnedBy(reply.triggeredByMemberId, memberId);

  if (isAgentReply) return { canEdit: false, canDelete: isCircleAdmin || isTrigger };

  return { canEdit: isAuthor, canDelete: isCircleAdmin || isAuthor };
};
