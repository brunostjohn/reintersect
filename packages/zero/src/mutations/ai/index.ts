import { aiClientToolMutators } from "./clientTools.ts";
import { aiConversationClientMutators } from "./conversation.ts";
import { aiCopyClientMutators } from "./copy.ts";
import { aiExecuteClientMutators } from "./execute.ts";
import { aiFeedbackClientMutators } from "./feedback.ts";
import { aiGenerationClientMutators } from "./generation.ts";
import { aiReactionClientMutators } from "./reactions.ts";
import { aiReadStateClientMutators } from "./readState.ts";
import { aiShareClientMutators } from "./share.ts";

export const aiClientMutators = {
  ...aiGenerationClientMutators,
  ...aiConversationClientMutators,
  ...aiFeedbackClientMutators,
  ...aiReadStateClientMutators,
  ...aiShareClientMutators,
  ...aiReactionClientMutators,
  ...aiClientToolMutators,
  ...aiCopyClientMutators,
  ...aiExecuteClientMutators,
};

export { aiClientToolMutators } from "./clientTools.ts";
export { aiConversationClientMutators } from "./conversation.ts";
export { aiCopyClientMutators } from "./copy.ts";
export { aiExecuteClientMutators, ExecutePostNotFoundError } from "./execute.ts";
export {
  EXECUTE_TITLE_MAX_LENGTH,
  EXECUTE_TITLE_PREFIX,
  executeConversationTitle,
} from "./executeTitle.ts";
export { aiFeedbackClientMutators } from "./feedback.ts";
export {
  AGENT_MESSAGE_SCHEMA_VERSION,
  aiGenerationClientMutators,
  assistantPlaceholderMessage,
  GENERATION_REQUEST_STALE_MS,
  type GenerationLifecycleFields,
  isGenerationActive,
} from "./generation.ts";
export { MAX_COPY_EVENTS, settledCopiedAssistantMessage } from "./messageParts.ts";
export { aiReactionClientMutators } from "./reactions.ts";
export { aiReadStateClientMutators } from "./readState.ts";
export {
  AddMessageReactionArgsSchema,
  CopyConversationArgsSchema,
  ExecutePostArgsSchema,
  PosthogSessionIdSchema,
  RejectClientToolArgsSchema,
  RemoveMessageReactionArgsSchema,
  StartGenerationArgsSchema,
} from "./schemas.ts";
export { aiShareClientMutators } from "./share.ts";
