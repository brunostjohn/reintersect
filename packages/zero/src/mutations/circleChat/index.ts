import { circleChatConversationStateMutators } from "#mutations/circleChat/conversationState";
import { circleChatCorrectionMutators } from "#mutations/circleChat/corrections";
import { circleChatMergeMutators } from "#mutations/circleChat/merges";
import { circleChatMessageMutators } from "#mutations/circleChat/messages";
import { circleChatStagedMutators } from "#mutations/circleChat/staged";
import { circleChatStatusMutators } from "#mutations/circleChat/statuses";

export const circleChatClientMutators = {
  ...circleChatMessageMutators,
  ...circleChatStagedMutators,
  ...circleChatCorrectionMutators,
  ...circleChatMergeMutators,
  ...circleChatConversationStateMutators,
  ...circleChatStatusMutators,
};

export type * from "#mutations/circleChat/types";
export { chatSendFloorMs } from "#mutations/circleChat/delivery";
export * from "#mutations/circleChat/schemas";
export {
  CircleChatFlag,
  CircleChatServerLog,
} from "#mutations/circleChat/serverHooks";
export { findStagedChatMessage } from "#mutations/circleChat/staged";
export {
  createChatConversation,
  insertConversationSurface,
  insertStreamEntry,
  surfaceTitle,
} from "#mutations/circleChat/surface";
export { circleChatSystemMutators } from "#mutations/circleChat/system";
