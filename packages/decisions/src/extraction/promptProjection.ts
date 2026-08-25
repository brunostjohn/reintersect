import type { DecisionConversation } from "#conversation/schemas";
import { Array } from "effect";

export const buildExtractionConversationProjection = (conversation: DecisionConversation) => ({
  referenceTime: conversation.referenceTime,
  ...(conversation.anchorMessageId === null
    ? {}
    : { anchorMessageId: conversation.anchorMessageId }),
  ...(conversation.resolution === undefined ? {} : { resolution: conversation.resolution }),
  title: conversation.title,
  members: Array.map(conversation.members, (member) => ({
    memberId: member.memberId,
    displayName: member.displayName,
  })),
  messages: conversation.messages,
});
