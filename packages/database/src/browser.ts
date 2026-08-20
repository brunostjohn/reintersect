import type { JSONContent } from "@tiptap/core";
import type { UIMessage } from "ai";
import type { AgentSystemEventPayload } from "./agentSystemEvents";
import type { LinkArtifactData } from "./artifacts";
import type { IntegrationConnectionMetadataPayload } from "./integrations";

declare global {
  namespace PrismaJson {
    /** Names must match the `/// [Name]` annotations in the Prisma schema exactly. */
    type TiptapDocument = JSONContent;
    type VercelAIUIMessage = UIMessage;
    type MemberAgentConversationArtifactData = LinkArtifactData;
    type AgentSystemEventData = AgentSystemEventPayload;
    type IntegrationConnectionMetadata = IntegrationConnectionMetadataPayload;
  }
}

export type {
  Account,
  AnthropicClaudeCodeAuth,
  Apikey,
  FileUpload,
  FileUploadStatus,
  GithubIntegrationAuth,
  IntegrationConnection,
  Invitation,
  LinearIntegrationAuth,
  Member,
  MemberAgentConversation,
  MemberAgentConversationArtifact,
  MemberAgentConversationAssistantMessage,
  MemberAgentConversationEvent,
  MemberAgentConversationSummary,
  MemberAgentConversationSystemCoreMemory,
  MemberAgentConversationSystemEvent,
  MemberAgentConversationUserMessage,
  MemberChatMessage,
  MemberFavourite,
  Notification,
  OpenAICodexAuth,
  Organization,
  Passkey,
  Prisma,
  SharedCircleToMemberAgentConversation,
  SharedMemberToMemberAgentConversation,
  SsoProvider,
  Subscription,
  Team,
  TeamMember,
  TeamMessageBoardEvent,
  TeamMessageBoardPost,
  TeamMessageBoardPostComment,
  TeamMessageBoardPostEvent,
  TeamPin,
  TeamVisibility,
  ThirdPartyModelAuth,
  TwoFactor,
  UploadLocation,
  User,
  Verification,
  Waitlist,
} from "../generatedClient/client";
export type { AgentSystemEventPayload } from "./agentSystemEvents";
export type {
  GithubInstallationState,
  IntegrationConnectionMetadataPayload,
} from "./integrations";
export {
  ConversationType,
  IntegrationProvider,
  ModelProvider,
  ReasoningEffort,
  SharePermission,
  TeamRole,
} from "../generatedClient/enums";
