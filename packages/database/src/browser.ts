import type {
  CallDebrief as CallDebriefPayload,
  CallSummary as CallSummaryPayload,
} from "@reintersect/calls";
import type { JSONContent } from "@tiptap/core";
import type { UIMessage } from "ai";
import type {
  AgentTaskPartChunkPartsPayload,
  HarnessJsonObject,
  HarnessToolSpecsPayload,
} from "./agentHarness";
import type { AgentSystemEventPayload } from "./agentSystemEvents";
import type { AgentConversationTodosPayload } from "./agentTodos";
import type {
  TranscriptChainSummary,
  TranscriptItemPreview,
  TranscriptPart,
  TranscriptSummary,
} from "./agentTranscript";
import type { LinkArtifactData } from "./artifacts";
import type {
  ConnectBurstStatePayload,
  ConnectCallMirrorPeoplePayload,
  ConnectSlackEventPayload,
} from "./connect";
import type { EmojiColourMapPayload } from "./emojiColours";
import type {
  IntegrationConnectionMetadataPayload,
  WorkspaceIntegrationMetadataPayload,
} from "./integrations";
import type { ReactionAnchor as ReactionAnchorPayload } from "./reactionAnchor";
import type {
  SlackArchiveReactionsPayload,
  SlackDetectedIntegrationsPayload,
  SlackEmojiManifestPayload,
} from "./slackImport";

declare global {
  namespace PrismaJson {
    /** Names must match the `/// [Name]` annotations in the Prisma schema exactly. */
    type TiptapDocument = JSONContent;
    type VercelAIUIMessage = UIMessage;
    type AgentTranscriptPart = TranscriptPart;
    type AgentTranscriptChainSummary = TranscriptChainSummary;
    type AgentTranscriptItemPreview = TranscriptItemPreview;
    type AgentTranscriptSummary = TranscriptSummary;
    type AgentConversationTodos = AgentConversationTodosPayload;
    type MemberAgentConversationArtifactData = LinkArtifactData;
    type AgentSystemEventData = AgentSystemEventPayload;
    type HarnessResumeState = HarnessJsonObject;
    type HarnessToolSpecs = HarnessToolSpecsPayload;
    type AgentTaskPartChunkParts = AgentTaskPartChunkPartsPayload;
    type IntegrationConnectionMetadata = IntegrationConnectionMetadataPayload;
    type WorkspaceIntegrationMetadata = WorkspaceIntegrationMetadataPayload;
    type CallSummary = CallSummaryPayload;
    type CallDebrief = CallDebriefPayload;
    type EmojiColourMap = EmojiColourMapPayload;
    type ReactionAnchor = ReactionAnchorPayload;
    type SlackArchiveReactions = SlackArchiveReactionsPayload;
    type SlackEmojiManifest = SlackEmojiManifestPayload;
    type SlackDetectedIntegrations = SlackDetectedIntegrationsPayload;
    type ConnectBurstState = ConnectBurstStatePayload;
    type ConnectCallMirrorPeople = ConnectCallMirrorPeoplePayload;
    type SlackEventPayload = ConnectSlackEventPayload;
  }
}

export type {
  Account,
  AgentEnvironmentVariable,
  AgentMemory,
  AgentMemoryProvenance,
  AgentMemoryScopeProfile,
  AnthropicClaudeCodeAuth,
  Apikey,
  CustomEmoji,
  CustomEmojiAlias,
  FileTransformStatus,
  FileUpload,
  FileUploadPart,
  FileUploadPartKind,
  FileUploadStatus,
  GithubIntegrationAuth,
  IntegrationConnection,
  Invitation,
  LinearIntegrationAuth,
  Member,
  MemberAgentConversation,
  MemberAgentConversationArtifact,
  MemberAgentConversationAssistantMessage,
  MemberAgentConversationCodingCommand,
  MemberAgentConversationCodingPreview,
  MemberAgentConversationCodingRepository,
  MemberAgentConversationCodingSandbox,
  MemberAgentConversationEvent,
  MemberAgentConversationQueuedMessage,
  MemberAgentConversationSummary,
  MemberAgentConversationSystemEvent,
  MemberAgentConversationTask,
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
  TeamBookmark,
  TeamBookmarkKind,
  TeamMember,
  TeamMessageBoardEvent,
  TeamMessageBoardPost,
  TeamMessageBoardPostComment,
  TeamMessageBoardPostEvent,
  TeamVisibility,
  ThirdPartyModelAuth,
  TwoFactor,
  UploadLocation,
  User,
  Verification,
  Waitlist,
  WebPageContentPart,
  WorkspaceGithubIntegrationAuth,
  WorkspaceGranolaIntegrationAuth,
  WorkspaceIntegration,
  WorkspaceLinearIntegrationAuth,
} from "../generatedClient/client";
export type {
  AgentTaskPartChunkPartsPayload,
  HarnessJsonObject,
  HarnessToolSpec,
  HarnessToolSpecsPayload,
} from "./agentHarness";
export type {
  AgentCompactionDonePayload,
  AgentCompactionPendingPayload,
  AgentCompactionSystemEventPayload,
  AgentExecuteSystemEventPayload,
  AgentSystemEventPayload,
  AgentSystemSummaryPayload,
} from "./agentSystemEvents";
export type { AgentTaskCompletedPayload } from "./agentTasks";
export type { AgentConversationTodo, AgentConversationTodosPayload } from "./agentTodos";
export type {
  ConnectBurstStatePayload,
  ConnectCallMirrorPeoplePayload,
  ConnectCallMirrorPerson,
  ConnectSlackEventPayload,
} from "./connect";
export type { EmojiColourMapPayload } from "./emojiColours";
export type {
  GithubInstallationState,
  IntegrationConnectionMetadataPayload,
  WorkspaceGithubIntegrationState,
  WorkspaceGranolaIntegrationState,
  WorkspaceIntegrationMetadataPayload,
  WorkspaceLinearIntegrationState,
} from "./integrations";
export type { ReactionAnchor } from "./reactionAnchor";
export type {
  SlackArchiveReaction,
  SlackArchiveReactionsPayload,
  SlackDetectedIntegration,
  SlackDetectedIntegrationsPayload,
  SlackEmojiManifestPayload,
} from "./slackImport";
export {
  AgentCodingCommandMode,
  AgentCodingCommandState,
  AgentCodingPreviewProtocol,
  AgentCodingPreviewState,
  AgentCodingSandboxState,
  AgentCodingSessionHost,
  AgentConversationPurpose,
  AgentMemoryKind,
  AgentMemoryScopeKind,
  AgentMemorySourceKind,
  AgentQueuedMessageKind,
  AgentQueuedMessageStatus,
  AgentTaskContinuationState,
  AgentTaskKind,
  AgentTaskState,
  ConversationType,
  IntegrationProvider,
  ModelAccountKind,
  ModelProvider,
  ReasoningEffort,
  SharePermission,
  TeamRole,
  WorkspaceIntegrationStatus,
} from "../generatedClient/enums";
export {
  AGENT_INITIATION_SYSTEM_EVENT_KIND,
  CIRCLE_THREAD_SYSTEM_EVENT_KIND,
  COMPACTION_SYSTEM_EVENT_KIND,
  EXECUTE_SYSTEM_EVENT_KIND,
  MANUAL_COMPACTION_STALE_MS,
} from "./agentSystemEvents";
export { AGENT_TASK_COMPLETED_SYSTEM_EVENT_KIND } from "./agentTasks";
