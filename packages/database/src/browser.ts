import type { JSONContent } from "@tiptap/core";
import type { UIMessage } from "ai";
import type { LinkArtifactData } from "./artifacts";

declare global {
  namespace PrismaJson {
    /** Names must match the `/// [Name]` annotations in the Prisma schema exactly. */
    type TiptapDocument = JSONContent;
    type VercelAIUIMessage = UIMessage;
    type MemberAgentConversationArtifactData = LinkArtifactData;
  }
}

export type {
  Account,
  AnthropicClaudeCodeAuth,
  Apikey,
  FileUpload,
  FileUploadStatus,
  Invitation,
  Member,
  MemberAgentConversation,
  MemberAgentConversationArtifact,
  MemberAgentConversationMessage,
  MemberAgentConversationSummary,
  MemberAgentConversationSystemCoreMemory,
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
export {
  ConversationType,
  ModelProvider,
  ReasoningEffort,
  TeamRole,
} from "../generatedClient/enums";
