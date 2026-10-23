BEGIN;

DROP INDEX "public"."MemberAgentConversation_memberId_idx";

COMMIT;

BEGIN;

DROP INDEX "public"."ThirdPartyModelAuth_userId_provider_idx";

COMMIT;

BEGIN;

DROP INDEX "public"."CallChatReaction_messageId_idx";

COMMIT;

BEGIN;

DROP INDEX "public"."VideoMomentReaction_fileUploadId_idx";

COMMIT;

BEGIN;

DROP INDEX "public"."MemberAgentConversationParticipant_conversationId_idx";

COMMIT;

BEGIN;

DROP INDEX "public"."WorkspaceGranolaIntegrationAuth_id_key";

COMMIT;

BEGIN;

DROP INDEX "public"."MemberAgentConversationAttachment_userMessageId_idx";

COMMIT;

BEGIN;

DROP INDEX "public"."MemberAgentConversationAttachment_assistantMessageId_idx";

COMMIT;

BEGIN;

DROP INDEX "public"."MemberFavourite_ownerId_idx";

COMMIT;

BEGIN;

DROP INDEX "public"."TeamMessageBoardPostSubscriber_teamMemberId_idx";

COMMIT;

BEGIN;

DROP INDEX "public"."WorkspaceLinearIntegrationAuth_id_key";

COMMIT;

BEGIN;

DROP INDEX "public"."WorkspaceIntegration_id_key";

COMMIT;

BEGIN;

DROP INDEX "public"."WorkspaceGithubIntegrationAuth_id_key";

COMMIT;

BEGIN;

DROP INDEX "public"."LinearIntegrationAuth_id_key";

COMMIT;

BEGIN;

DROP INDEX "public"."GithubIntegrationAuth_id_key";

COMMIT;

BEGIN;

DROP INDEX "public"."IntegrationConnection_id_key";

COMMIT;

BEGIN;

DROP INDEX "public"."ThirdPartyModelAuth_id_key";

COMMIT;

BEGIN;

DROP INDEX "public"."OpenAICodexAuth_id_key";

COMMIT;

BEGIN;

DROP INDEX "public"."AnthropicClaudeCodeAuth_id_key";

COMMIT;

BEGIN;

DROP INDEX "public"."SearchQuery_query_idx";

COMMIT;

BEGIN;

DROP INDEX "public"."CodingCommandOutputChunk_commandId_createdAt_idx";

COMMIT;
