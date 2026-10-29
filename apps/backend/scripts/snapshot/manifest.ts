export interface SnapshotTable {
  readonly table: string;
  readonly where: string;
  readonly overrides?: Record<string, string>;
}

export type SnapshotBucket = "apollo" | "aphrodite";

export interface SnapshotAssetSource {
  readonly table: string;
  readonly column: string;
  readonly bucket: SnapshotBucket;
  readonly where?: string;
}

export interface SnapshotAssetKey {
  readonly key: string;
  readonly bucket: SnapshotBucket;
}

export interface SnapshotColumn {
  readonly name: string;
  readonly type: string;
}

export interface SnapshotArchiveTable {
  readonly name: string;
  readonly file: string;
  readonly rows: number;
  readonly redactedRows: number;
  readonly columns: ReadonlyArray<SnapshotColumn>;
}

export interface SnapshotAsset extends SnapshotAssetKey {
  readonly file: string;
  readonly contentType: string;
}

export interface SnapshotOrganization {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
}

export interface SnapshotSource {
  readonly migrationHead: string | null;
  readonly migrationCount: number;
}

export interface SnapshotManifest {
  readonly version: number;
  readonly name: string;
  readonly organization: SnapshotOrganization;
  readonly takenAt: string;
  readonly source: SnapshotSource;
  readonly notificationDays: number | null;
  readonly tables: ReadonlyArray<SnapshotArchiveTable>;
  readonly missingTables: ReadonlyArray<string>;
  readonly assets: ReadonlyArray<SnapshotAsset>;
  readonly excludedTables: ReadonlyArray<string>;
}

export const SNAPSHOT_VERSION = 2;
export const ENUM_CAST_TOKEN = "::TYPE";
export const NOTIFICATION_TABLE = "Notification";
export const MIGRATIONS_TABLE = "_prisma_migrations";
const ORGANIZATION_OWNED = '"organizationId" = $1';
const MEMBERS = 'SELECT id FROM member WHERE "organizationId" = $1';
const MEMBER_USERS = 'SELECT "userId" FROM member WHERE "organizationId" = $1';
const TEAMS = 'SELECT id FROM "Team" WHERE "orgId" = $1';
const APP_STREAMS = `SELECT id FROM "AppStream" WHERE "teamId" IN (${TEAMS})`;
const POSTS = `SELECT id FROM "TeamMessageBoardPost" WHERE "teamId" IN (${TEAMS})`;
const CALLS = `SELECT id FROM "Call" WHERE "teamId" IN (${TEAMS})`;
const CALL_MIRRORS = `SELECT id FROM "ConnectCallMirror" WHERE "teamId" IN (${TEAMS})`;
const OWNED_COMMENTS = `("postId" IN (${POSTS}) OR "teamId" IN (${TEAMS}))`;
const COMMENTS = `SELECT id FROM "TeamMessageBoardPostComment" WHERE ${OWNED_COMMENTS}`;
const DECISIONS = `SELECT id FROM "TeamMessageBoardPostDecision" WHERE "postId" IN (${POSTS})`;
const POLLS = `SELECT id FROM "Poll" WHERE "postId" IN (${POSTS})`;
const DECISION_RUNS = `SELECT id FROM "TeamMessageBoardPostDecisionRun" WHERE "postId" IN (${POSTS})`;
const CHAT_MESSAGES = `SELECT id FROM "MemberChatMessage" WHERE "fromMemberId" IN (${MEMBERS}) AND "toMemberId" IN (${MEMBERS})`;
const CONVERSATIONS = 'SELECT id FROM "MemberAgentConversation" WHERE "organizationId" = $1';
const USER_MESSAGES = `SELECT id FROM "MemberAgentConversationUserMessage" WHERE "conversationId" IN (${CONVERSATIONS})`;
const ASSISTANT_MESSAGES = `SELECT id FROM "MemberAgentConversationAssistantMessage" WHERE "conversationId" IN (${CONVERSATIONS})`;
const SANDBOXES = `SELECT id FROM "MemberAgentConversationCodingSandbox" WHERE "conversationId" IN (${CONVERSATIONS})`;
const TASKS = `SELECT id FROM "MemberAgentConversationTask" WHERE "conversationId" IN (${CONVERSATIONS})`;
const FILE_UPLOADS = `SELECT id FROM "fileUploads" WHERE "memberId" IN (${MEMBERS})`;
const MEMORIES = 'SELECT id FROM "AgentMemory" WHERE "organizationId" = $1';
const CODING_SESSIONS = 'SELECT id FROM "AgentCodingSession" WHERE "organizationId" = $1';
const STORIES = 'SELECT id FROM "Story" WHERE "organizationId" = $1';
const SLACK_IMPORTS = 'SELECT id FROM "ChatImport" WHERE "organizationId" = $1';
const SLACK_IMPORTED_ACTORS = `SELECT "actorId" FROM "ChatImportPerson" WHERE "importId" IN (${SLACK_IMPORTS}) AND "actorId" IS NOT NULL`;
const CONNECTIONS = `SELECT "connectionId" FROM "TeamConnectionPeer" WHERE "teamId" IN (${TEAMS}) OR "organizationId" = $1`;
const CONNECT_PEERS = `SELECT id FROM "TeamConnectionPeer" WHERE "connectionId" IN (${CONNECTIONS})`;
const ON_EXPORTED_MESSAGE = `("dmMessageId" IS NULL OR "dmMessageId" IN (${CHAT_MESSAGES})) AND ("chatMessageId" IS NULL OR "chatMessageId" IN (${COMMENTS}))`;
const OWNED_PROMISES = `"ownerMemberId" IN (${MEMBERS}) AND ${ON_EXPORTED_MESSAGE} AND ("teamId" IS NULL OR "teamId" IN (${TEAMS}))`;
const PROMISES = `SELECT id FROM "MemberPromise" WHERE ${OWNED_PROMISES}`;
const WATCHES = 'SELECT id FROM "CircleAgentWatch" WHERE "organizationId" = $1';
const VOICE_MEMOS = `SELECT id FROM "VoiceMemo" WHERE ${ORGANIZATION_OWNED}`;
const APP_INSTALLS = 'SELECT id FROM "AppInstall" WHERE "organizationId" = $1';
const INSTALLED_APPS = 'SELECT "appId" FROM "AppInstall" WHERE "organizationId" = $1';
const INSTALLED_VERSIONS = `SELECT "versionId" FROM "AppInstall" WHERE "organizationId" = $1 UNION SELECT "pinnedVersionId" FROM "AppInstall" WHERE "organizationId" = $1 AND "pinnedVersionId" IS NOT NULL`;

export const EXCLUDED_TABLES: ReadonlySet<string> = new Set([
  MIGRATIONS_TABLE,
  "Voiceprint",
  "VoiceSpeakerClip",
  "BackfillRun",
  "BackfillRunItem",
  "BackfillRunEvent",
  "MemberAgentConversationCodingReviewSnapshot",
  "MemberAgentConversationCodingReviewSnapshotFile",
  "account",
  "apikey",
  "twoFactor",
  "passkey",
  "jwks",
  "verification",
  "ssoProvider",
  "waitlist",
  "invite_code",
  "approved_email_domain",
  "prospect_circle",
  "SearchQuery",
  "UserWebPushSubscription",
  "UserPushToken",
  "OAuthApplication",
  "OAuthAccessToken",
  "OAuthConsent",
  "McpWorkspaceSelection",
  "IntegrationConnection",
  "WorkspaceIntegration",
  "WorkspaceGithubIntegrationAuth",
  "WorkspaceLinearIntegrationAuth",
  "WorkspaceGranolaIntegrationAuth",
  "GithubIntegrationAuth",
  "LinearIntegrationAuth",
  "ThirdPartyModelAuth",
  "OpenAICodexAuth",
  "AnthropicClaudeCodeAuth",
  "ModelAccountScopedLimit",
  "ModelLimitSchedule",
  "WorkspaceModelShare",
  "WorkspaceModelPoolStatus",
  "AgentEnvironmentVariable",
  "AgentEnvironmentVariableSecret",
  "AppStreamSecret",
  "MemberAgentConversationCodingSandboxSecret",
  "MemberAgentConversationCodingCommandEnvironment",
  "MemberAgentConversationCodingCommandOutputChunk",
  "MemberAgentConversationHarnessSession",
  "MemberAgentConversationTaskOutputChunk",
  "FileUploadDerivative",
  "CallGuestCredential",
  "fileUploadParts",
  "WebPage",
  "WebPageContent",
  "webPageContentParts",
  "WebFavicon",
  "VideoAssetTranscriptCue",
  "ChatImportPrivate",
  "ActorPrivate",
  "ChatImportPersonContact",
  "CallCounterpartContact",
  "ChatImportExportPart",
  "ChatImportFile",
  "ChatImportBookmark",
  "ChatImportDirectMessage",
  "CircleAgentTurn",
  "CircleAgentAction",
  "CircleAgentCheckBack",
  "TeamConnectionSecret",
  "ConnectInvite",
  "ConnectDelivery",
  "ConnectChatInstallation",
  "ConnectChatInstallationSecret",
  "ConnectChatEvent",
  "ConnectChatPeerSecret",
  "ConnectViewerSession",
  "ConnectChannelMember",
  "ConnectChatUserGroup",
  "ConnectLaneLease",
  "PublicLink",
  "PublicLinkSnapshot",
  "MessagePlacementLog",
  "PlacementInputSnapshot",
  "MessageActLog",
  "ReferenceContextRun",
  "CardTaskLog",
  "CircleTaskLog",
  "CommentReactionRemoval",
  "ProactiveFeedbackEvent",
  "ConversationCorrection",
  "StructuringTombstone",
  "StructuringExportCursor",
  "MemberPromiseRevision",
  "MemberPromiseCheck",
  "MemberPromiseEvent",
  "MemberPromiseCheckRun",
  "DmPairStateRun",
  "DmTaskLog",
  "DmAgentTurn",
  "DmAgentAction",
  "DmAgentReaction",
  "ActivityItem",
  "ActivityRequestRecord",
  "ActivityBulkAction",
  "MemberActivityState",
  "MemberBrief",
  "AppSecret",
  "AppEnvVar",
  "AppInstallConfig",
  "AppAuthorizationCode",
  "AppDomain",
  "AppGithubTrust",
  "HostedRepository",
  "AppDelivery",
  "AppInvocation",
  "AppInvocationToken",
  "AppEventSubscription",
  "AppSearchObject",
  "AppPublishRequest",
  "IntegrationBlock",
  "IntegrationBlockData",
  "IntegrationBlockActionRef",
  "IntegrationBlockViewerValue",
  "IntegrationBlockAudienceSlot",
  "IntegrationBlockAudienceMember",
  "IntegrationBlockTally",
  "IntegrationBlockMirror",
  "McpConnector",
  "McpConnectorSecret",
  "McpConnection",
  "McpConnectionSecret",
  "McpClientRegistration",
  "AgentToolApproval",
  "ConnectorResourceMemberAccess",
  "StoryUnit",
  "StoryUnitCursor",
  "StoryThemeProfile",
  "StoryTaskLog",
  "StoryView",
  "MemberStoryBrief",
]);

export const SNAPSHOT_TABLES: ReadonlyArray<SnapshotTable> = [
  {
    table: "user",
    where: `id IN (${MEMBER_USERS})`,
    overrides: {
      stripeCustomerId: "NULL",
      banned: "NULL",
      banReason: "NULL",
      banExpires: "NULL",
      emailVerified: "true",
      twoFactorEnabled: "false",
      normalizedEmail: 'lower("email")',
    },
  },
  {
    table: "organization",
    where: "id = $1",
    overrides: { stripeCustomerId: "NULL", metadata: "NULL" },
  },
  { table: "member", where: ORGANIZATION_OWNED },
  { table: "MemberPresence", where: `"id" IN (${MEMBERS})` },
  {
    table: "MemberProfile",
    where: `"memberId" IN (${MEMBERS})`,
    overrides: { phone: "NULL", email: "NULL", bannerImage: "NULL" },
  },
  {
    table: "MemberPersonPin",
    where: `"memberId" IN (${MEMBERS}) AND "pinnedMemberId" IN (${MEMBERS})`,
  },
  { table: "CircleAgentWorkspaceModel", where: ORGANIZATION_OWNED },
  { table: "CircleAgentMemberModel", where: `"memberId" IN (${MEMBERS})` },
  { table: "MemberProactiveReadGrant", where: `"memberId" IN (${MEMBERS})` },
  {
    table: "invitation",
    where: ORGANIZATION_OWNED,
    overrides: { email: `'invite-' || "id" || '@example.invalid'` },
  },
  { table: "workspace_domain_join_dismissal", where: ORGANIZATION_OWNED },
  {
    table: "subscription",
    where: '"referenceId" = $1',
    overrides: { stripeCustomerId: "NULL", stripeSubscriptionId: "NULL" },
  },
  { table: "Team", where: '"orgId" = $1' },
  { table: "TeamHead", where: `"id" IN (${TEAMS})` },
  { table: "AppStream", where: `"teamId" IN (${TEAMS})` },
  { table: "AppStreamActivity", where: `"id" IN (${APP_STREAMS})` },
  {
    table: "App",
    where: `id IN (${INSTALLED_APPS})`,
    overrides: {
      organizationId: "$1::text",
      ownerMemberId: `(CASE WHEN "ownerMemberId" IN (${MEMBERS}) THEN "ownerMemberId" END)`,
      endpointUrl: "NULL",
      sourceRepositoryId: "NULL",
    },
  },
  {
    table: "AppVersion",
    where: `id IN (${INSTALLED_VERSIONS})`,
    overrides: {
      createdByMemberId: `(CASE WHEN "createdByMemberId" IN (${MEMBERS}) THEN "createdByMemberId" END)`,
    },
  },
  {
    table: "AppInstall",
    where: ORGANIZATION_OWNED,
    overrides: {
      status: `(CASE WHEN "status"::text = 'Revoked' THEN 'Revoked' ELSE 'Suspended' END)${ENUM_CAST_TOKEN}`,
      installedByMemberId: `(CASE WHEN "installedByMemberId" IN (${MEMBERS}) THEN "installedByMemberId" END)`,
    },
  },
  {
    table: "TeamConnection",
    where: `id IN (${CONNECTIONS})`,
    overrides: {
      status: `(CASE WHEN "status"::text = 'active' THEN 'paused' ELSE "status"::text END)${ENUM_CAST_TOKEN}`,
      createdByMemberId: `(CASE WHEN "createdByMemberId" IN (${MEMBERS}) THEN "createdByMemberId" END)`,
    },
  },
  {
    table: "TeamConnectionPeer",
    where: `"connectionId" IN (${CONNECTIONS})`,
    overrides: {
      teamId: `(CASE WHEN "teamId" IN (${TEAMS}) THEN "teamId" END)`,
      organizationId: `(CASE WHEN "organizationId" = $1 THEN "organizationId" END)`,
      chatInstallationId: "NULL",
    },
  },
  {
    table: "Actor",
    where: `"memberId" IN (${MEMBERS}) OR "appStreamId" IN (${APP_STREAMS}) OR "appInstallId" IN (${APP_INSTALLS}) OR id IN (${SLACK_IMPORTED_ACTORS}) OR "kind" = 'agent' OR "sourcePeerId" IN (${CONNECT_PEERS})`,
    overrides: {
      claimedByMemberId: `(CASE WHEN "claimedByMemberId" IN (${MEMBERS}) THEN "claimedByMemberId" END)`,
    },
  },
  { table: "TeamMember", where: `"teamId" IN (${TEAMS})` },
  {
    table: "TeamMemberReadState",
    where: `"id" IN (SELECT id FROM "TeamMember" WHERE "teamId" IN (${TEAMS}))`,
  },
  { table: "AppStreamSubscription", where: `"appStreamId" IN (${APP_STREAMS})` },
  { table: "TeamBookmark", where: `"teamId" IN (${TEAMS})` },
  { table: "CustomEmoji", where: ORGANIZATION_OWNED },
  { table: "CustomEmojiAlias", where: ORGANIZATION_OWNED },
  { table: "TeamMessageBoardPost", where: `"teamId" IN (${TEAMS})` },
  { table: "TeamMessageBoardPostCounts", where: `"id" IN (${POSTS})` },
  { table: "TeamMessageBoardEvent", where: `"teamId" IN (${TEAMS})` },
  { table: "TeamMessageBoardActivity", where: `"teamId" IN (${TEAMS})` },
  { table: "TeamMessageBoardPostComment", where: OWNED_COMMENTS },
  { table: "ConnectCallMirror", where: `"teamId" IN (${TEAMS})` },
  { table: "ConnectObject", where: `"connectionId" IN (${CONNECTIONS})` },
  {
    table: "ConnectReplica",
    where: `"peerId" IN (${CONNECT_PEERS})`,
    overrides: {
      postId: `(CASE WHEN "postId" IN (${POSTS}) THEN "postId" END)`,
      commentId: `(CASE WHEN "commentId" IN (${COMMENTS}) THEN "commentId" END)`,
      callMirrorId: `(CASE WHEN "callMirrorId" IN (${CALL_MIRRORS}) THEN "callMirrorId" END)`,
    },
  },
  { table: "TeamMessageBoardPostEvent", where: `"rootPostId" IN (${POSTS})` },
  { table: "TeamMessageBoardPostReaction", where: `"postId" IN (${POSTS})` },
  { table: "TeamMessageBoardPostSubscriber", where: `"postId" IN (${POSTS})` },
  { table: "TeamMessageBoardPostTopCommenter", where: `"postId" IN (${POSTS})` },
  { table: "TeamMessageBoardPostCommentReaction", where: `"commentId" IN (${COMMENTS})` },
  { table: "TeamMessageBoardPostCommentThreadSubscriber", where: `"commentId" IN (${COMMENTS})` },
  { table: "Poll", where: `"postId" IN (${POSTS})` },
  { table: "PollOption", where: `"pollId" IN (${POLLS})` },
  { table: "PollVote", where: `"pollId" IN (${POLLS})` },
  { table: "TeamMessageBoardPostDecision", where: `"postId" IN (${POSTS})` },
  { table: "TeamMessageBoardPostDecisionParticipant", where: `"decisionId" IN (${DECISIONS})` },
  {
    table: "TeamMessageBoardPostDecisionRun",
    where: `"postId" IN (${POSTS})`,
    overrides: {
      status: `(CASE WHEN "status"::text IN ('published', 'insufficient', 'failed', 'superseded') THEN "status"::text ELSE 'failed' END)${ENUM_CAST_TOKEN}`,
    },
  },
  {
    table: "TeamMessageBoardPostDecisionRunPrivate",
    where: `"runId" IN (${DECISION_RUNS})`,
    overrides: { conversation: "NULL", composition: "NULL" },
  },
  {
    table: "Call",
    where: `"teamId" IN (${TEAMS})`,
    overrides: { shareToken: `md5(random()::text || "id")`, recapShareToken: "NULL" },
  },
  { table: "CallParticipant", where: `"callId" IN (${CALLS})` },
  { table: "CallParticipantSession", where: `"callId" IN (${CALLS})` },
  {
    table: "CallInvite",
    where: `"callId" IN (${CALLS})`,
    overrides: { tokenHash: "NULL", recapTokenHash: "NULL" },
  },
  { table: "CallChatMessage", where: `"callId" IN (${CALLS})` },
  { table: "CallChatReaction", where: `"callId" IN (${CALLS})` },
  { table: "CallListenSession", where: `"callId" IN (${CALLS})` },
  { table: "CallTranscriptSegment", where: `"callId" IN (${CALLS})` },
  { table: "CallLiveItem", where: `"callId" IN (${CALLS})` },
  { table: "CallOffRecordPeriod", where: `"callId" IN (${CALLS})` },
  { table: "CallDebrief", where: `"callId" IN (${CALLS})` },
  { table: "Person", where: ORGANIZATION_OWNED },
  { table: "PersonMergeSuggestion", where: ORGANIZATION_OWNED },
  { table: "PersonPromise", where: ORGANIZATION_OWNED },
  { table: "MemberPromisePersonCounterpart", where: `"promiseId" IN (${PROMISES})` },
  { table: "ConversationExternalWait", where: ORGANIZATION_OWNED },
  { table: "VoiceMemo", where: ORGANIZATION_OWNED },
  { table: "VoiceMemoSpeaker", where: `"memoId" IN (${VOICE_MEMOS})` },
  { table: "VoiceMemoSegment", where: `"memoId" IN (${VOICE_MEMOS})` },
  { table: "CallCounterpart", where: `"teamId" IN (${TEAMS})` },
  { table: "CircleStatus", where: `"teamId" IN (${TEAMS})` },
  { table: "ConversationCard", where: `"teamId" IN (${TEAMS})` },
  { table: "ConversationMember", where: `"teamId" IN (${TEAMS})` },
  { table: "ConversationStatusChange", where: `"teamId" IN (${TEAMS})` },
  { table: "CircleStreamEntry", where: `"teamId" IN (${TEAMS})` },
  { table: "AppStreamLogEntry", where: `"teamId" IN (${TEAMS})` },
  { table: "ProactiveMessage", where: `"teamId" IN (${TEAMS})` },
  { table: "CircleAgentNote", where: ORGANIZATION_OWNED, overrides: { sourceTurnId: "NULL" } },
  {
    table: "CircleAgentRoutine",
    where: ORGANIZATION_OWNED,
    overrides: { sourceTurnId: "NULL", nextRunAt: "NULL" },
  },
  { table: "CircleAgentWatch", where: ORGANIZATION_OWNED, overrides: { sourceTurnId: "NULL" } },
  { table: "CircleAgentWatchHit", where: `"watchId" IN (${WATCHES})` },
  { table: "CircleAgentWatchSweep", where: ORGANIZATION_OWNED },
  { table: "PostDraft", where: `"memberId" IN (${MEMBERS})` },
  { table: "EditorDraft", where: `"memberId" IN (${MEMBERS})` },
  { table: "ConnectorResource", where: ORGANIZATION_OWNED, overrides: { webPageId: "NULL" } },
  { table: "PostResource", where: ORGANIZATION_OWNED },
  { table: "TeamMessageBoardPostDecisionResource", where: `"decisionId" IN (${DECISIONS})` },
  { table: "PostLink", where: ORGANIZATION_OWNED },
  { table: "PostReplyHint", where: ORGANIZATION_OWNED },
  {
    table: "PostReplyHintSource",
    where: `"hintId" IN (SELECT id FROM "PostReplyHint" WHERE ${ORGANIZATION_OWNED}) AND ("messageId" IS NULL OR "messageId" IN (${COMMENTS}))`,
  },
  {
    table: "ReferenceOccurrence",
    where: `${ORGANIZATION_OWNED} AND "directMessageId" IS NULL`,
  },
  { table: "ReferenceContext", where: ORGANIZATION_OWNED },
  {
    table: "MemberChatConversation",
    where: `"fromMemberId" IN (${MEMBERS}) AND "toMemberId" IN (${MEMBERS})`,
  },
  {
    table: "MemberChatMessage",
    where: `"fromMemberId" IN (${MEMBERS}) AND "toMemberId" IN (${MEMBERS})`,
  },
  { table: "MemberChatMessageReaction", where: `"messageId" IN (${CHAT_MESSAGES})` },
  {
    table: "DmPairState",
    where: `"memberAId" IN (${MEMBERS}) AND "memberBId" IN (${MEMBERS})`,
  },
  {
    table: "MemberPromise",
    where: OWNED_PROMISES,
    overrides: { callId: `(CASE WHEN "callId" IN (${CALLS}) THEN "callId" END)` },
  },
  {
    table: "MemberPromiseCounterpart",
    where: `"promiseId" IN (${PROMISES}) AND "memberId" IN (${MEMBERS})`,
  },
  {
    table: "DmMoveRequest",
    where: `"requesterMemberId" IN (${MEMBERS}) AND "partnerMemberId" IN (${MEMBERS}) AND "teamId" IN (${TEAMS})`,
  },
  { table: "FollowUp", where: `"memberId" IN (${MEMBERS}) AND ${ON_EXPORTED_MESSAGE}` },
  { table: "MemberFavourite", where: `"ownerId" IN (${MEMBERS})` },
  { table: "MemberConversationNudgeDismissal", where: `"postId" IN (${POSTS})` },
  { table: "Notification", where: `"memberId" IN (${MEMBERS})` },
  { table: "fileUploads", where: `"memberId" IN (${MEMBERS})` },
  { table: "VideoAsset", where: `"fileUploadId" IN (${FILE_UPLOADS})` },
  { table: "VideoMomentReaction", where: `"fileUploadId" IN (${FILE_UPLOADS})` },
  {
    table: "MemberAgentConversation",
    where: ORGANIZATION_OWNED,
    overrides: {
      ongoingStreamId: "NULL",
      generationRequestedAt: "NULL",
      generationRequestedById: "NULL",
    },
  },
  {
    table: "MemberAgentConversationState",
    where: `"id" IN (${CONVERSATIONS})`,
    overrides: {
      ongoingStreamId: "NULL",
      generationRequestedAt: "NULL",
      generationRequestedById: "NULL",
    },
  },
  { table: "MemberAgentConversationRead", where: `"conversationId" IN (${CONVERSATIONS})` },
  { table: "MemberAgentConversationParticipant", where: `"conversationId" IN (${CONVERSATIONS})` },
  { table: "MemberAgentConversationMute", where: `"conversationId" IN (${CONVERSATIONS})` },
  {
    table: "MemberAgentConversationPin",
    where: `"memberId" IN (${MEMBERS}) AND "conversationId" IN (${CONVERSATIONS})`,
  },
  { table: "MemberAgentConversationEvent", where: `"conversationId" IN (${CONVERSATIONS})` },
  { table: "MemberAgentConversationUserMessage", where: `"conversationId" IN (${CONVERSATIONS})` },
  {
    table: "MemberAgentConversationAssistantMessage",
    where: `"conversationId" IN (${CONVERSATIONS})`,
  },
  {
    table: "MemberAgentConversationAssistantSegment",
    where: `"conversationId" IN (${CONVERSATIONS})`,
  },
  {
    table: "MemberAgentConversationAssistantItem",
    where: `"conversationId" IN (${CONVERSATIONS})`,
  },
  {
    table: "MemberAgentConversationAssistantItemDetail",
    where: `"conversationId" IN (${CONVERSATIONS})`,
  },
  {
    table: "MemberAgentConversationAssistantItemOutput",
    where: `"conversationId" IN (${CONVERSATIONS})`,
  },
  { table: "MemberAgentConversationSystemEvent", where: `"conversationId" IN (${CONVERSATIONS})` },
  {
    table: "MemberAgentConversationQueuedMessage",
    where: `"conversationId" IN (${CONVERSATIONS}) AND "status" = 'Consumed'`,
  },
  {
    table: "MemberAgentConversationSummary",
    where: `"memberAgentConversationId" IN (${CONVERSATIONS})`,
  },
  {
    table: "MemberAgentConversationArtifact",
    where: `"memberAgentConversationId" IN (${CONVERSATIONS})`,
  },
  {
    table: "MemberAgentConversationMessageFeedback",
    where: `"assistantMessageId" IN (${ASSISTANT_MESSAGES})`,
  },
  {
    table: "MemberAgentConversationMessageReaction",
    where: `("userMessageId" IN (${USER_MESSAGES}) OR "assistantMessageId" IN (${ASSISTANT_MESSAGES}))`,
  },
  { table: "MemberAgentConversationAttachment", where: `"fileUploadId" IN (${FILE_UPLOADS})` },
  {
    table: "SharedMemberToMemberAgentConversation",
    where: `"conversationId" IN (${CONVERSATIONS})`,
  },
  {
    table: "SharedCircleToMemberAgentConversation",
    where: `"conversationId" IN (${CONVERSATIONS})`,
  },
  {
    table: "MemberAgentConversationPanelTab",
    where: `"conversationId" IN (${CONVERSATIONS})`,
  },
  {
    table: "MemberAgentConversationReviewComment",
    where: `"conversationId" IN (${CONVERSATIONS})`,
  },
  {
    table: "MemberAgentConversationCodingSandbox",
    where: `"conversationId" IN (${CONVERSATIONS})`,
    overrides: {
      vercelSandboxName: `'snapshot-' || "id"`,
      state: `'Expired'${ENUM_CAST_TOKEN}`,
      runtimeSessionId: "NULL",
      previewGatewayOrigin: "NULL",
    },
  },
  {
    table: "MemberAgentConversationCodingRepository",
    where: `"sandboxId" IN (${SANDBOXES})`,
    overrides: { githubInstallationId: "'snapshot'" },
  },
  {
    table: "MemberAgentConversationCodingConfigurationPullRequest",
    where: `"sandboxId" IN (${SANDBOXES})`,
  },
  {
    table: "MemberAgentConversationCodingCommand",
    where: `"sandboxId" IN (${SANDBOXES})`,
    overrides: {
      vercelSessionId: `'snapshot-' || "id"`,
      vercelCommandId: `'snapshot-' || "id"`,
      state: `(CASE WHEN "state"::text IN ('Queued', 'Running') THEN 'Lost' ELSE "state"::text END)${ENUM_CAST_TOKEN}`,
      nextWatchAt: "NULL",
    },
  },
  {
    table: "MemberAgentConversationCodingPreview",
    where: `"sandboxId" IN (${SANDBOXES})`,
    overrides: {
      hostname: `'snapshot-' || "id"`,
      state: `'Stopped'${ENUM_CAST_TOKEN}`,
      runtimeSessionId: "NULL",
    },
  },
  {
    table: "MemberAgentConversationTask",
    where: `"conversationId" IN (${CONVERSATIONS})`,
    overrides: {
      state: `(CASE WHEN "state"::text = 'Running' THEN 'Lost' ELSE "state"::text END)${ENUM_CAST_TOKEN}`,
      continuationState: `'Disabled'${ENUM_CAST_TOKEN}`,
      continuationClaimId: "NULL",
    },
  },
  { table: "Story", where: ORGANIZATION_OWNED, overrides: { updateRequestedAt: "NULL" } },
  {
    table: "StoryState",
    where: `"storyId" IN (${STORIES})`,
    overrides: { writingSince: "NULL" },
  },
  { table: "AgentMemory", where: ORGANIZATION_OWNED },
  { table: "AgentMemoryEntity", where: ORGANIZATION_OWNED },
  { table: "AgentMemoryEntityAlias", where: ORGANIZATION_OWNED },
  { table: "AgentMemoryRelation", where: ORGANIZATION_OWNED },
  { table: "AgentMemoryScopeProfile", where: ORGANIZATION_OWNED },
  { table: "AgentMemoryContradiction", where: ORGANIZATION_OWNED },
  { table: "AgentMemoryProvenance", where: `"memoryId" IN (${MEMORIES})` },
  { table: "AgentMemoryConversationCursor", where: `"conversationId" IN (${CONVERSATIONS})` },
  { table: "AgentMemoryPostCursor", where: `"postId" IN (${POSTS})` },
  {
    table: "ChatImport",
    where: ORGANIZATION_OWNED,
    overrides: {
      status: `(CASE WHEN "status"::text = 'active' THEN 'cancelled' ELSE "status"::text END)${ENUM_CAST_TOKEN}`,
      activeOrganizationId: "NULL",
      joinToken: "NULL",
    },
  },
  { table: "ChatImportGroup", where: `"importId" IN (${SLACK_IMPORTS})` },
  { table: "ChatImportChannel", where: `"importId" IN (${SLACK_IMPORTS})` },
  { table: "ChatImportPerson", where: `"importId" IN (${SLACK_IMPORTS})` },
  { table: "ChatImportSharedTeam", where: `"importId" IN (${SLACK_IMPORTS})` },
  { table: "ChatArchiveMessage", where: ORGANIZATION_OWNED },
  { table: "ChatArchiveMessageFile", where: `"importId" IN (${SLACK_IMPORTS})` },
  { table: "AgentCodingSession", where: ORGANIZATION_OWNED },
  { table: "AgentCodingSessionEvent", where: `"sessionId" IN (${CODING_SESSIONS})` },
  {
    table: "StorySource",
    where: ORGANIZATION_OWNED,
    overrides: { callId: `(CASE WHEN "callId" IN (${CALLS}) THEN "callId" END)` },
  },
  { table: "StoryPhaseChange", where: `"storyId" IN (${STORIES})` },
  { table: "StoryRevision", where: `"storyId" IN (${STORIES})` },
  { table: "StoryRevisionOp", where: `"storyId" IN (${STORIES})` },
  { table: "StoryPassCursor", where: `"storyId" IN (${STORIES})` },
  { table: "StoryReaction", where: `"storyId" IN (${STORIES})` },
  { table: "MemberStoryRead", where: `"storyId" IN (${STORIES})` },
  {
    table: "StoryAgentRun",
    where: `"storyId" IN (${STORIES})`,
    overrides: {
      state: `(CASE WHEN "state"::text IN ('queued', 'gathering', 'streaming') THEN 'failed' ELSE "state"::text END)${ENUM_CAST_TOKEN}`,
    },
  },
  { table: "StoryGuidance", where: ORGANIZATION_OWNED },
  { table: "StoryActivityDay", where: `"storyId" IN (${STORIES})` },
  { table: "StoryMemoryFact", where: `"storyId" IN (${STORIES})` },
  { table: "StorySteer", where: ORGANIZATION_OWNED },
  { table: "StoryCorrection", where: ORGANIZATION_OWNED },
  { table: "StoryBlockOrigin", where: `"storyId" IN (${STORIES})` },
  {
    table: "StoryDoc",
    where: `"storyId" IN (${STORIES})`,
    overrides: { sealed: "true", fenceToken: "0", ownerReplicaKey: "NULL" },
  },
  { table: "StoryDocUpdate", where: `"storyId" IN (${STORIES})` },
  { table: "StoryDocSnapshot", where: `"storyId" IN (${STORIES})` },
  { table: "StoryGate", where: `"storyId" IN (${STORIES})` },
  { table: "StoryCitation", where: ORGANIZATION_OWNED },
  { table: "MemberAgentInitiation", where: ORGANIZATION_OWNED },
  { table: "WorkspaceIntegrationCircleLink", where: ORGANIZATION_OWNED },
  { table: "WorkspaceIntegrationWorkspaceLink", where: ORGANIZATION_OWNED },
  { table: "ConnectorWriteBack", where: ORGANIZATION_OWNED },
  {
    table: "ConnectorImport",
    where: ORGANIZATION_OWNED,
    overrides: {
      status: `(CASE WHEN "status"::text IN ('pending', 'running') THEN 'failed' ELSE "status"::text END)${ENUM_CAST_TOKEN}`,
    },
  },
];

export const SECRET_PATTERNS: ReadonlyArray<RegExp> = [
  /gh[pousr]_[A-Za-z0-9]{20,}/,
  /github_pat_[A-Za-z0-9_]{20,}/,
  /glpat-[A-Za-z0-9_-]{20,}/,
  /lin_api_[A-Za-z0-9]{20,}/,
  /grn_[A-Za-z0-9]{20,}/,
  /\bsk-[A-Za-z0-9_-]{16,}/,
  /xox[abp]-[A-Za-z0-9-]{10,}/,
  /npm_[A-Za-z0-9]{30,}/,
  /AKIA[0-9A-Z]{16}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
];

export const REDACTION_MARKER = "[redacted]";

const SECRET_COLUMN_PATTERN = /token|secret|password|apikey|encrypted/i;

export const KEPT_CREDENTIAL_NAMED_COLUMNS: ReadonlySet<string> = new Set([
  "ChatImport.tokenRevokedAt",
  "StoryDoc.secretSalt",
  "StoryDocUpdate.fenceToken",
  "StoryDocSnapshot.fenceToken",
]);

export const leaksCredentialColumn = (entry: SnapshotTable, column: string) => {
  const override = entry.overrides?.[column]?.trim();

  return (
    SECRET_COLUMN_PATTERN.test(column) &&
    !KEPT_CREDENTIAL_NAMED_COLUMNS.has(`${entry.table}.${column}`) &&
    (!override || override === `"${column}"`)
  );
};

export const ASSET_SOURCES: ReadonlyArray<SnapshotAssetSource> = [
  { table: "user", column: "image", bucket: "apollo" },
  { table: "organization", column: "logo", bucket: "apollo" },
  { table: "Team", column: "image", bucket: "aphrodite" },
  { table: "CustomEmoji", column: "image", bucket: "apollo" },
  { table: "ChatImportPerson", column: "avatarKey", bucket: "apollo" },
  {
    table: "fileUploads",
    column: "objectUrl",
    bucket: "aphrodite",
    where: `"bucket" = 'aphrodite' AND "status" = 'Uploaded'`,
  },
];
