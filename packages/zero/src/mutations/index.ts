import type {} from "@reintersect/effect";
import { defineMutators } from "@reintersect/database/zero";
import { activityBulkClientMutators } from "#mutations/activityBulk";
import { briefClientMutators, homeClientMutators } from "#mutations/activityHome";
import { activityItemClientMutators } from "#mutations/activityItem";
import { agentConversationPinClientMutators } from "#mutations/agentConversationPin";
import {
  AddMessageReactionArgsSchema,
  AGENT_MESSAGE_SCHEMA_VERSION,
  type AutoShareChoice,
  aiClientMutators,
  aiClientToolMutators,
  aiCopyClientMutators,
  aiExecuteClientMutators,
  aiReactionClientMutators,
  aiShareClientMutators,
  aiSteerSystemMutators,
  aiTranscriptUpgradeClientMutators,
  applyWorkspaceAutoShare,
  areAttachmentsFinalizedFor,
  assistantMessageColumns,
  assistantPlaceholderMessage,
  bumpSharedParticipants,
  COMPACT_COMMAND_TEXT,
  CompactConversationArgsSchema,
  ContinueGenerationArgsSchema,
  CopyConversationArgsSchema,
  chatConversationTitle,
  compactCommandContent,
  consumeBankedCompaction,
  EnqueueCompactionArgsSchema,
  EnqueueMessageArgsSchema,
  EXECUTE_TITLE_PREFIX,
  ExecutePostArgsSchema,
  ExecutePostNotFoundError,
  executeConversationTitle,
  forwardedSteerRowId,
  GENERATION_REQUEST_STALE_MS,
  type GenerationLifecycleFields,
  guardAgentLock,
  guardAgentModel,
  guardCapability,
  guardCompactable,
  insertCompactionRows,
  insertSteerRows,
  isFinalizedAttachmentFor,
  isForwardedSteerRow,
  isGenerationActive,
  LimitScheduleArgsSchema,
  lastPendingQueuedPosition,
  MANUAL_COMPACTION_STALE_MS,
  MAX_COPY_EVENTS,
  MAX_MESSAGE_ATTACHMENT_BYTES,
  MAX_TRANSCRIPT_UPGRADES,
  type MessageAttachmentFile,
  messageAttachmentAnalytics,
  nextQueuePosition,
  PosthogSessionIdSchema,
  pendingAssistantTurn,
  RejectClientToolArgsSchema,
  RemoveMessageReactionArgsSchema,
  RemoveQueuedMessageArgsSchema,
  ReorderQueuedMessageArgsSchema,
  ResumeQueueArgsSchema,
  ResumeWhenAvailableArgsSchema,
  SendQueuedMessageNowArgsSchema,
  StartGenerationArgsSchema,
  SteerGenerationArgsSchema,
  StoredJsonValue,
  settledCopiedAssistantMessage,
  stampSharedReply,
  UpgradeTranscriptsArgsSchema,
  updateConversationOnSend,
  upsertMessageAttachments,
  upsertParticipant,
  upsertTranscriptRows,
} from "#mutations/ai/index";
import { apiKeyClientMutators } from "#mutations/apiKey";
import {
  AppConversationEngagementSignalSchema,
  appConversationClientMutators,
} from "#mutations/appConversation";
import {
  appCommandOptionsSummary,
  appInvocationClientMutators,
  DismissAppInvocationArgsSchema,
  RunAppCommandArgsSchema,
} from "#mutations/appInvocation";
import {
  APP_STREAM_MARK_SEEN_MAX_STREAMS,
  AppStreamAvatarToolkitSlugSchema,
  AppStreamAvatarUrlSchema,
  AppStreamNameSchema,
  appStreamClientMutators,
} from "#mutations/appStream";
import {
  CALL_INVITEES_MAX,
  CALL_NOTE_MAX_LENGTH,
  CALL_TITLE_MAX_LENGTH,
  CallNotScheduledError,
  CancelCallArgsSchema,
  CreateCallArgsSchema,
  callClientMutators,
  InviteToCallArgsSchema,
  RenameCallArgsSchema,
  RescheduleCallArgsSchema,
  RsvpCallArgsSchema,
  ShareCallRecapArgsSchema,
  UnshareCallRecapArgsSchema,
} from "#mutations/calls";
import {
  callDmClientMutators,
  DeclineDmCallArgsSchema,
  StartDmCallArgsSchema,
} from "#mutations/calls.dm";
import { callDmScheduleClientMutators, ScheduleDmArgsSchema } from "#mutations/calls.dmSchedule";
import {
  CHAT_IMPORT_FOLDS_MAX,
  CHAT_IMPORT_GROUPS_MAX,
  ConfirmSlackCirclesArgsSchema,
  chatImportClientMutators,
  disprovenBotFeed,
  provenBotFeed,
  provenInactive,
  SLACK_BOT_FEED_MAX_HUMAN_AUTHORS,
  SLACK_BOT_FEED_MIN_BOT_SHARE,
  SLACK_BOT_FEED_MIN_SAMPLED_MESSAGES,
} from "#mutations/chatImport";
import {
  circleAgentMutators,
  circleAgentSystemMutators,
  UnpromptedChatCircleNotChatError,
} from "#mutations/circleAgent";
import { circleAgentNotepadClientMutators } from "#mutations/circleAgentNotepad";
import {
  CircleChatFlag,
  CircleChatServerLog,
  circleChatClientMutators,
  circleChatSystemMutators,
  createChatConversation,
  insertConversationSurface,
  insertStreamEntry,
  surfaceTitle,
} from "#mutations/circleChat/index";
import { circleMembershipClientMutators } from "#mutations/circleMembership";
import { commentCoreClientMutators } from "#mutations/comment";
import { commentSubscriptionClientMutators } from "#mutations/comment.subscription";
import { assertCommentDeletable } from "#mutations/comment.utils";
import {
  commentWatermarkClientMutators,
  MarkManyAsReadSchema,
} from "#mutations/comment.watermarks";
import { commentReactionClientMutators } from "#mutations/commentReaction";
import {
  conversationNudgeClientMutators,
  DismissConversationNudgeArgsSchema,
} from "#mutations/conversationNudges";
import { customEmojiClientMutators } from "#mutations/customEmoji";
import {
  DecideArgsSchema,
  DecisionAnchorReplyNotFoundError,
  DecisionPostNotFoundError,
  DecisionRemovalTargetChangedError,
  decisionClientMutators,
  RemoveDecisionArgsSchema,
} from "#mutations/decision";
import {
  dmClientMutators,
  followUpClientMutators,
  promiseClientMutators,
} from "#mutations/dmExtras/index";
import { editorDraftClientMutators } from "#mutations/editorDraft";
import {
  AddFavouriteArgsSchema,
  type FavouriteTarget,
  FavouriteTargetSchema,
  favouriteClientMutators,
  RemoveFavouriteArgsSchema,
  ReorderFavouriteArgsSchema,
} from "#mutations/favourite";
import {
  DispatchIntegrationBlockActionArgsSchema,
  findLockedIntegrationBlock,
  IntegrationBlockActionInputSchema,
  IntegrationBlockIdArgsSchema,
  IntegrationBlockViewerValueSchema,
  integrationBlockClientMutators,
  SetIntegrationBlockViewerValueArgsSchema,
} from "#mutations/integrationBlock";
import { integrationsClientMutators } from "#mutations/integrations";
import {
  findLockedAccessiblePost,
  findLockedAccessiblePostWithTeam,
  findLockedAccessibleTeamById,
  findLockedAccessibleTeamBySlug,
  findLockedCircleMessage,
  findLockedCommentPost,
  findLockedDeletablePostByTeamSlug,
  findLockedOwnedPostByTeamSlug,
} from "#mutations/lockedEntities";
import { lockMemberRow, lockPostMentionParticipants, lockPostRow } from "#mutations/locking";
import {
  memberClientMutators,
  SETUP_ITEM_SLUGS,
  type SetupItemSlug,
  SetupItemSlugSchema,
} from "#mutations/member";
import { memberProfileClientMutators } from "#mutations/memberProfile";
import { messageCoreClientMutators } from "#mutations/message";
import { messageReadStateClientMutators } from "#mutations/message.readState";
import { messageStagedClientMutators } from "#mutations/message.staged";
import { messageReactionClientMutators } from "#mutations/messageReaction";
import {
  ModelPoolAccountArgsSchema,
  ModelShareArgsSchema,
  modelPoolClientMutators,
} from "#mutations/modelPool";
import { notificationsClientMutators } from "#mutations/notifications";
import {
  CircleAgentModelArgsSchema,
  orgClientMutators,
  requireWorkspaceAdmin,
  SetAgentChatAutoShareArgsSchema,
  SetPublicLinksEnabledArgsSchema,
  SetWorkspaceCallSettingArgsSchema,
  type WorkspaceCallSetting,
} from "#mutations/org";
import {
  AddPanelTabArgsSchema,
  NavigatePanelTabArgsSchema,
  PANEL_TAB_LIMIT,
  PANEL_TAB_TITLE_MAX_LENGTH,
  panelTabClientMutators,
  RemovePanelTabArgsSchema,
  RenamePanelTabArgsSchema,
  ReorderPanelTabArgsSchema,
} from "#mutations/panelTab";
import { peopleClientMutators } from "#mutations/people";
import { conversationClientMutators, personPromiseClientMutators } from "#mutations/personItems";
import { personPinClientMutators } from "#mutations/personPin";
import { pollClientMutators } from "#mutations/poll";
import {
  isValidPositionKey,
  resolveAppendPosition,
  resolveBetweenPosition,
} from "#mutations/position";
import {
  DismissPostLinkArgsSchema,
  DismissPostResourceArgsSchema,
  postClientMutators,
  RestorePostResourceArgsSchema,
} from "#mutations/post";
import { postDraftClientMutators } from "#mutations/postDraft";
import { postReactionClientMutators } from "#mutations/postReaction";
import { proactiveReadClientMutators } from "#mutations/proactiveRead";
import {
  CreatePublicLinkArgsSchema,
  publicLinkClientMutators,
  RotatePublicLinkArgsSchema,
  StopPublicLinkArgsSchema,
} from "#mutations/publicLinks";
import {
  REVIEW_COMMENT_BODY_MAX_LENGTH,
  REVIEW_COMMENT_EXCERPT_LINE_MAX_LENGTH,
  REVIEW_COMMENT_EXCERPT_MAX_LINES,
  REVIEW_COMMENT_LIMIT,
  reviewCommentClientMutators,
} from "#mutations/reviewComment";
import { searchesClientMutators } from "#mutations/searches";
import { storyClientMutators } from "#mutations/stories/index";
import {
  CircleDescriptionSchema,
  freeCircleSlug,
  SetCircleAgentLevelArgsSchema,
  TEAM_DESCRIPTION_MAX_LENGTH,
  teamClientMutators,
  UpdateCircleEmojiArgsSchema,
} from "#mutations/team";
import {
  AddTeamBookmarkArgsSchema,
  MoveTeamBookmarkArgsSchema,
  RemoveTeamBookmarkArgsSchema,
  teamBookmarkClientMutators,
  UpdateTeamBookmarkArgsSchema,
} from "#mutations/teamBookmark";
import { type TeamNotificationMode, teamMemberClientMutators } from "#mutations/teamMember";
import {
  type PostNotificationPreference,
  type PostNotificationPreferenceAction,
  PostNotificationPreferenceActionSchema,
  PostNotificationPreferenceSchema,
  type PostResourceDismissalGroup,
} from "#mutations/types";
import {
  CreateVideoMomentReactionArgsSchema,
  DeleteVideoMomentReactionArgsSchema,
  videoMomentReactionClientMutators,
} from "#mutations/videoMomentReaction";
import { voiceClientMutators } from "#mutations/voice";
import {
  DisconnectWorkspaceIntegrationArgsSchema,
  ImportWindowNotAllowedError,
  LinkCircleConnectorArgsSchema,
  LinkWorkspaceConnectorArgsSchema,
  type ReimportedConnectorLink,
  SetConnectorCommentBackArgsSchema,
  SetConnectorHistoryDaysArgsSchema,
  UnlinkCircleConnectorArgsSchema,
  UnlinkWorkspaceConnectorArgsSchema,
  workspaceIntegrationsClientMutators,
} from "#mutations/workspaceIntegrations";

export type { Schema, SessionContext } from "#index";

export const commentClientMutators = {
  ...commentCoreClientMutators,
  ...commentSubscriptionClientMutators,
  ...commentWatermarkClientMutators,
};

export const messageClientMutators = {
  ...messageCoreClientMutators,
  ...messageReadStateClientMutators,
  ...messageStagedClientMutators,
};

const __clientMutators = {
  activity: { ...activityItemClientMutators, ...activityBulkClientMutators },
  agentConversationPin: agentConversationPinClientMutators,
  ai: aiClientMutators,
  apiKey: apiKeyClientMutators,
  brief: briefClientMutators,
  home: homeClientMutators,
  calls: { ...callClientMutators, ...callDmClientMutators, ...callDmScheduleClientMutators },
  circleAgentNotepad: circleAgentNotepadClientMutators,
  circleChat: circleChatClientMutators,
  circleMembership: circleMembershipClientMutators,
  appConversation: appConversationClientMutators,
  appInvocation: appInvocationClientMutators,
  appStream: appStreamClientMutators,
  comment: commentClientMutators,
  commentReaction: commentReactionClientMutators,
  conversation: conversationClientMutators,
  conversationNudges: conversationNudgeClientMutators,
  customEmoji: customEmojiClientMutators,
  decision: decisionClientMutators,
  dm: dmClientMutators,
  editorDraft: editorDraftClientMutators,
  favourite: favouriteClientMutators,
  followUp: followUpClientMutators,
  integrationBlock: integrationBlockClientMutators,
  integrations: integrationsClientMutators,
  member: memberClientMutators,
  modelPool: modelPoolClientMutators,
  memberProfile: memberProfileClientMutators,
  message: messageClientMutators,
  messageReaction: messageReactionClientMutators,
  notifications: notificationsClientMutators,
  org: orgClientMutators,
  panelTab: panelTabClientMutators,
  people: peopleClientMutators,
  personPin: personPinClientMutators,
  personPromise: personPromiseClientMutators,
  post: postClientMutators,
  postDraft: postDraftClientMutators,
  promise: promiseClientMutators,
  proactiveRead: proactiveReadClientMutators,
  reviewComment: reviewCommentClientMutators,
  postReaction: postReactionClientMutators,
  publicLinks: publicLinkClientMutators,
  poll: pollClientMutators,
  searches: searchesClientMutators,
  stories: storyClientMutators,
  chatImport: chatImportClientMutators,
  team: teamClientMutators,
  teamBookmark: teamBookmarkClientMutators,
  teamMember: teamMemberClientMutators,
  videoMomentReaction: videoMomentReactionClientMutators,
  voice: voiceClientMutators,
  workspaceIntegrations: workspaceIntegrationsClientMutators,
};

export type ClientMutatorsUntouched = typeof __clientMutators;

export const clientMutators = defineMutators(__clientMutators);
export type * from "#mutations/circleChat/types";
export { isPrivateThreadKind } from "#chatImport/privacy";
export * from "#mutations/activityAgent";
export * from "#mutations/activityBulk";
export * from "#mutations/activityHome";
export * from "#mutations/activityItem";
export * from "#mutations/agentConversationPin";
export * from "#mutations/apiKey";
export { privacyCounts } from "#mutations/chatImportPrivacy";
export {
  CancelScheduleArgsSchema,
  circleAgentNotepadClientMutators,
  DeleteNoteArgsSchema,
  EditNoteArgsSchema,
  type NotepadSurface,
  NotepadSurfaceSchema,
} from "#mutations/circleAgentNotepad";
export { chatSendFloorMs, findStagedChatMessage } from "#mutations/circleChat/index";
export * from "#mutations/circleChat/schemas";
export {
  SharedConversationExternalCircleError,
  SharedConversationNotChatError,
  SharedConversationOtherWorkspaceError,
  SharedConversationPrivateCircleError,
  sharedConversationIds,
} from "#mutations/circleChat/system.overlap";
export * from "#mutations/circleMembership";
export * from "#mutations/circleState";
export { commentSubtreeReplyIds } from "#mutations/comment";
export * from "#mutations/dmExtras/index";
export {
  CustomStatusArgsSchema,
  PresenceOverrideArgsSchema,
  requireStatusUntil,
  TimeZoneSchema,
} from "#mutations/member";
export * from "#mutations/memberProfile";
export * from "#mutations/message.call";
export {
  DropStagedDirectMessageArgsSchema,
  findStagedDirectMessage,
  MarkStagedDirectMessageFailedArgsSchema,
  PublishStagedDirectMessageArgsSchema,
} from "#mutations/message.staged";
export * from "#mutations/notificationMute";
export * from "#mutations/people";
export * from "#mutations/personItems";
export * from "#mutations/personPin";
export {
  findLockedPoll,
  PollDeadlineArgsSchema,
  PollIdArgsSchema,
  PollResponseArgsSchema,
  pollClientMutators,
} from "#mutations/poll";
export { markChatConversationOpened } from "#mutations/postSubscriberRead";
export {
  PROACTIVE_READ_KEY_MAX_LENGTH,
  proactiveReadClientMutators,
  SetProactiveReadArgsSchema,
} from "#mutations/proactiveRead";
export { rejectStagedMessage, STAGED_MESSAGE_REFUSAL } from "#mutations/stagedMessages";
export * from "#mutations/stories/index";
export * from "#mutations/turnState";
export * from "#mutations/voice";
export {
  AddFavouriteArgsSchema,
  AddMessageReactionArgsSchema,
  AddPanelTabArgsSchema,
  AddTeamBookmarkArgsSchema,
  AGENT_MESSAGE_SCHEMA_VERSION,
  APP_STREAM_MARK_SEEN_MAX_STREAMS,
  AppConversationEngagementSignalSchema,
  AppStreamAvatarToolkitSlugSchema,
  AppStreamAvatarUrlSchema,
  AppStreamNameSchema,
  type AutoShareChoice,
  aiClientMutators,
  aiClientToolMutators,
  aiCopyClientMutators,
  aiExecuteClientMutators,
  aiReactionClientMutators,
  aiShareClientMutators,
  aiSteerSystemMutators,
  aiTranscriptUpgradeClientMutators,
  appCommandOptionsSummary,
  appConversationClientMutators,
  appInvocationClientMutators,
  applyWorkspaceAutoShare,
  appStreamClientMutators,
  areAttachmentsFinalizedFor,
  assertCommentDeletable,
  assistantMessageColumns,
  assistantPlaceholderMessage,
  bumpSharedParticipants,
  CALL_INVITEES_MAX,
  CALL_NOTE_MAX_LENGTH,
  CALL_TITLE_MAX_LENGTH,
  CallNotScheduledError,
  CancelCallArgsSchema,
  CHAT_IMPORT_FOLDS_MAX,
  CHAT_IMPORT_GROUPS_MAX,
  CircleAgentModelArgsSchema,
  CircleChatFlag,
  CircleChatServerLog,
  CircleDescriptionSchema,
  COMPACT_COMMAND_TEXT,
  CompactConversationArgsSchema,
  ConfirmSlackCirclesArgsSchema,
  ContinueGenerationArgsSchema,
  CopyConversationArgsSchema,
  CreateCallArgsSchema,
  CreatePublicLinkArgsSchema,
  CreateVideoMomentReactionArgsSchema,
  callClientMutators,
  callDmClientMutators,
  callDmScheduleClientMutators,
  chatConversationTitle,
  chatImportClientMutators,
  circleAgentMutators,
  circleAgentSystemMutators,
  circleChatClientMutators,
  circleChatSystemMutators,
  commentReactionClientMutators,
  compactCommandContent,
  consumeBankedCompaction,
  conversationNudgeClientMutators,
  createChatConversation,
  customEmojiClientMutators,
  DecideArgsSchema,
  DecisionAnchorReplyNotFoundError,
  DecisionPostNotFoundError,
  DecisionRemovalTargetChangedError,
  DeclineDmCallArgsSchema,
  DeleteVideoMomentReactionArgsSchema,
  DisconnectWorkspaceIntegrationArgsSchema,
  DismissAppInvocationArgsSchema,
  DismissConversationNudgeArgsSchema,
  DismissPostLinkArgsSchema,
  DismissPostResourceArgsSchema,
  DispatchIntegrationBlockActionArgsSchema,
  decisionClientMutators,
  disprovenBotFeed,
  EnqueueCompactionArgsSchema,
  EnqueueMessageArgsSchema,
  EXECUTE_TITLE_PREFIX,
  ExecutePostArgsSchema,
  ExecutePostNotFoundError,
  editorDraftClientMutators,
  executeConversationTitle,
  type FavouriteTarget,
  FavouriteTargetSchema,
  favouriteClientMutators,
  findLockedAccessiblePost,
  findLockedAccessiblePostWithTeam,
  findLockedAccessibleTeamById,
  findLockedAccessibleTeamBySlug,
  findLockedCircleMessage,
  findLockedCommentPost,
  findLockedDeletablePostByTeamSlug,
  findLockedIntegrationBlock,
  findLockedOwnedPostByTeamSlug,
  forwardedSteerRowId,
  freeCircleSlug,
  GENERATION_REQUEST_STALE_MS,
  type GenerationLifecycleFields,
  guardAgentLock,
  guardAgentModel,
  guardCapability,
  guardCompactable,
  ImportWindowNotAllowedError,
  IntegrationBlockActionInputSchema,
  IntegrationBlockIdArgsSchema,
  IntegrationBlockViewerValueSchema,
  InviteToCallArgsSchema,
  insertCompactionRows,
  insertConversationSurface,
  insertSteerRows,
  insertStreamEntry,
  integrationBlockClientMutators,
  integrationsClientMutators,
  isFinalizedAttachmentFor,
  isForwardedSteerRow,
  isGenerationActive,
  isValidPositionKey,
  LimitScheduleArgsSchema,
  LinkCircleConnectorArgsSchema,
  LinkWorkspaceConnectorArgsSchema,
  lastPendingQueuedPosition,
  lockMemberRow,
  lockPostMentionParticipants,
  lockPostRow,
  MANUAL_COMPACTION_STALE_MS,
  MAX_COPY_EVENTS,
  MAX_MESSAGE_ATTACHMENT_BYTES,
  MAX_TRANSCRIPT_UPGRADES,
  MarkManyAsReadSchema,
  type MessageAttachmentFile,
  ModelPoolAccountArgsSchema,
  ModelShareArgsSchema,
  MoveTeamBookmarkArgsSchema,
  memberClientMutators,
  messageAttachmentAnalytics,
  messageReactionClientMutators,
  modelPoolClientMutators,
  NavigatePanelTabArgsSchema,
  nextQueuePosition,
  notificationsClientMutators,
  orgClientMutators,
  PANEL_TAB_LIMIT,
  PANEL_TAB_TITLE_MAX_LENGTH,
  PosthogSessionIdSchema,
  type PostNotificationPreference,
  type PostNotificationPreferenceAction,
  PostNotificationPreferenceActionSchema,
  PostNotificationPreferenceSchema,
  type PostResourceDismissalGroup,
  panelTabClientMutators,
  pendingAssistantTurn,
  postClientMutators,
  postDraftClientMutators,
  postReactionClientMutators,
  provenBotFeed,
  provenInactive,
  publicLinkClientMutators,
  REVIEW_COMMENT_BODY_MAX_LENGTH,
  REVIEW_COMMENT_EXCERPT_LINE_MAX_LENGTH,
  REVIEW_COMMENT_EXCERPT_MAX_LINES,
  REVIEW_COMMENT_LIMIT,
  type ReimportedConnectorLink,
  RejectClientToolArgsSchema,
  RemoveDecisionArgsSchema,
  RemoveFavouriteArgsSchema,
  RemoveMessageReactionArgsSchema,
  RemovePanelTabArgsSchema,
  RemoveQueuedMessageArgsSchema,
  RemoveTeamBookmarkArgsSchema,
  RenameCallArgsSchema,
  RenamePanelTabArgsSchema,
  ReorderFavouriteArgsSchema,
  ReorderPanelTabArgsSchema,
  ReorderQueuedMessageArgsSchema,
  RescheduleCallArgsSchema,
  RestorePostResourceArgsSchema,
  ResumeQueueArgsSchema,
  ResumeWhenAvailableArgsSchema,
  RotatePublicLinkArgsSchema,
  RsvpCallArgsSchema,
  RunAppCommandArgsSchema,
  requireWorkspaceAdmin,
  resolveAppendPosition,
  resolveBetweenPosition,
  reviewCommentClientMutators,
  ScheduleDmArgsSchema,
  SETUP_ITEM_SLUGS,
  SendQueuedMessageNowArgsSchema,
  SetAgentChatAutoShareArgsSchema,
  SetCircleAgentLevelArgsSchema,
  SetConnectorCommentBackArgsSchema,
  SetConnectorHistoryDaysArgsSchema,
  SetIntegrationBlockViewerValueArgsSchema,
  SetPublicLinksEnabledArgsSchema,
  type SetupItemSlug,
  SetupItemSlugSchema,
  SetWorkspaceCallSettingArgsSchema,
  ShareCallRecapArgsSchema,
  SLACK_BOT_FEED_MAX_HUMAN_AUTHORS,
  SLACK_BOT_FEED_MIN_BOT_SHARE,
  SLACK_BOT_FEED_MIN_SAMPLED_MESSAGES,
  StartDmCallArgsSchema,
  StartGenerationArgsSchema,
  SteerGenerationArgsSchema,
  StopPublicLinkArgsSchema,
  StoredJsonValue,
  searchesClientMutators,
  settledCopiedAssistantMessage,
  stampSharedReply,
  surfaceTitle,
  TEAM_DESCRIPTION_MAX_LENGTH,
  type TeamNotificationMode,
  teamBookmarkClientMutators,
  teamClientMutators,
  teamMemberClientMutators,
  UnlinkCircleConnectorArgsSchema,
  UnlinkWorkspaceConnectorArgsSchema,
  UnpromptedChatCircleNotChatError,
  UnshareCallRecapArgsSchema,
  UpdateCircleEmojiArgsSchema,
  UpdateTeamBookmarkArgsSchema,
  UpgradeTranscriptsArgsSchema,
  updateConversationOnSend,
  upsertMessageAttachments,
  upsertParticipant,
  upsertTranscriptRows,
  videoMomentReactionClientMutators,
  type WorkspaceCallSetting,
  workspaceIntegrationsClientMutators,
};
