import { circleChatConversationStateMutators } from "#mutations/circleChat/conversationState";
import { circleChatCorrectionMutators } from "#mutations/circleChat/corrections";
import { circleChatMergeMutators } from "#mutations/circleChat/merges";
import { circleChatMessageMutators } from "#mutations/circleChat/messages";
import { circleChatStatusMutators } from "#mutations/circleChat/statuses";

export const circleChatClientMutators = {
  ...circleChatMessageMutators,
  ...circleChatCorrectionMutators,
  ...circleChatMergeMutators,
  ...circleChatConversationStateMutators,
  ...circleChatStatusMutators,
};

export type * from "#mutations/circleChat/types";
export * from "#mutations/circleChat/schemas";
export {
  CircleChatFlag,
  CircleChatServerLog,
} from "#mutations/circleChat/serverHooks";
export {
  createChatConversation,
  insertConversationSurface,
  insertStreamEntry,
  surfaceTitle,
} from "#mutations/circleChat/surface";
export { circleChatSystemMutators } from "#mutations/circleChat/system";
