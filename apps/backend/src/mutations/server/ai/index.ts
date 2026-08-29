import { aiClientToolServerMutators } from "./clientTools.ts";
import { aiConversationServerMutators } from "./conversation.ts";
import { aiCopyServerMutators } from "./copy.ts";
import { aiExecuteServerMutators } from "./execute.ts";
import { aiFeedbackServerMutators } from "./feedback.ts";
import { aiGenerationServerMutators } from "./generation.ts";
import { aiReactionServerMutators } from "./reactions.ts";
import { aiShareServerMutators } from "./share.ts";

export const aiServerMutators = {
  ...aiGenerationServerMutators,
  ...aiFeedbackServerMutators,
  ...aiConversationServerMutators,
  ...aiShareServerMutators,
  ...aiReactionServerMutators,
  ...aiClientToolServerMutators,
  ...aiCopyServerMutators,
  ...aiExecuteServerMutators,
};

export { aiClientToolServerMutators } from "./clientTools.ts";
export { aiConversationServerMutators } from "./conversation.ts";
export { aiCopyServerMutators } from "./copy.ts";
export { aiExecuteServerMutators } from "./execute.ts";
export { aiFeedbackServerMutators } from "./feedback.ts";
export { aiGenerationServerMutators } from "./generation.ts";
export { aiReactionServerMutators } from "./reactions.ts";
export { aiShareServerMutators } from "./share.ts";
