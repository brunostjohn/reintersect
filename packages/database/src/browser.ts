import type { JSONContent } from "@tiptap/core";
import type { UIMessage } from "ai";
import type { AgentSystemEventPayload } from "./agentSystemEvents";
import type { LinkArtifactData } from "./artifacts";
import type {
  IntegrationConnectionMetadataPayload,
  WorkspaceIntegrationMetadataPayload,
} from "./integrations";

declare global {
  namespace PrismaJson {
    /** Names must match the `/// [Name]` annotations in the Prisma schema exactly. */
    type TiptapDocument = JSONContent;
    type VercelAIUIMessage = UIMessage;
    type MemberAgentConversationArtifactData = LinkArtifactData;
    type AgentSystemEventData = AgentSystemEventPayload;
    type IntegrationConnectionMetadata = IntegrationConnectionMetadataPayload;
    type WorkspaceIntegrationMetadata = WorkspaceIntegrationMetadataPayload;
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
  WorkspaceGithubIntegrationAuth,
  WorkspaceIntegration,
  WorkspaceLinearIntegrationAuth,
} from "../generatedClient/client";
export type {
  AgentExecuteSystemEventPayload,
  AgentSystemEventPayload,
  AgentSystemSummaryPayload,
} from "./agentSystemEvents";
export type {
  GithubInstallationState,
  IntegrationConnectionMetadataPayload,
  WorkspaceGithubIntegrationState,
  WorkspaceIntegrationMetadataPayload,
} from "./integrations";
export {
  AgentConversationPurpose,
  ConversationType,
  IntegrationProvider,
  ModelProvider,
  ReasoningEffort,
  SharePermission,
  TeamRole,
  WorkspaceIntegrationStatus,
} from "../generatedClient/enums";
export { EXECUTE_SYSTEM_EVENT_KIND } from "./agentSystemEvents";
