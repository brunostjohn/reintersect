import { aiClientToolServerMutators } from "./clientTools.ts";
import { aiCompactionServerMutators } from "./compaction.ts";
import { aiConversationServerMutators } from "./conversation.ts";
import { aiCopyServerMutators } from "./copy.ts";
import { aiExecuteServerMutators } from "./execute.ts";
import { aiFeedbackServerMutators } from "./feedback.ts";
import { aiGenerationServerMutators } from "./generation.ts";
import { aiLimitScheduleServerMutators } from "./limitSchedule.ts";
import { aiQueueServerMutators } from "./queue.ts";
import { aiReactionServerMutators } from "./reactions.ts";
import { aiShareServerMutators } from "./share.ts";
import { aiTranscriptUpgradeServerMutators } from "./transcriptUpgrade.ts";

export const aiServerMutators = {
  ...aiGenerationServerMutators,
  ...aiQueueServerMutators,
  ...aiFeedbackServerMutators,
  ...aiConversationServerMutators,
  ...aiShareServerMutators,
  ...aiReactionServerMutators,
  ...aiClientToolServerMutators,
  ...aiCopyServerMutators,
  ...aiExecuteServerMutators,
  ...aiCompactionServerMutators,
  ...aiLimitScheduleServerMutators,
  ...aiTranscriptUpgradeServerMutators,
};

export { aiClientToolServerMutators } from "./clientTools.ts";
export { aiCompactionServerMutators } from "./compaction.ts";
export { aiConversationServerMutators } from "./conversation.ts";
export { aiCopyServerMutators } from "./copy.ts";
export { aiExecuteServerMutators } from "./execute.ts";
export { aiFeedbackServerMutators } from "./feedback.ts";
export { aiGenerationServerMutators } from "./generation.ts";
export { aiLimitScheduleServerMutators } from "./limitSchedule.ts";
export { aiQueueServerMutators } from "./queue.ts";
export { aiReactionServerMutators } from "./reactions.ts";
export { aiShareServerMutators } from "./share.ts";
export { aiTranscriptUpgradeServerMutators } from "./transcriptUpgrade.ts";
