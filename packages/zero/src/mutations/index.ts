import type {} from "@reintersect/effect";
import { defineMutators } from "@reintersect/database/zero";
import {
  AddMessageReactionArgsSchema,
  AGENT_MESSAGE_SCHEMA_VERSION,
  aiClientMutators,
  aiClientToolMutators,
  aiCopyClientMutators,
  aiExecuteClientMutators,
  aiReactionClientMutators,
  aiShareClientMutators,
  areAttachmentsFinalizedFor,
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
  ExecutePostArgsSchema,
  ExecutePostNotFoundError,
  executeConversationTitle,
  GENERATION_REQUEST_STALE_MS,
  type GenerationLifecycleFields,
  guardCompactable,
  insertCompactionRows,
  insertSteerRows,
  isFinalizedAttachmentFor,
  isGenerationActive,
  lastPendingQueuedPosition,
  MANUAL_COMPACTION_STALE_MS,
  MAX_COPY_EVENTS,
  MAX_MESSAGE_ATTACHMENT_BYTES,
  type MessageAttachmentFile,
  messageAttachmentAnalytics,
  nextQueuePosition,
  PosthogSessionIdSchema,
  RejectClientToolArgsSchema,
  RemoveMessageReactionArgsSchema,
  RemoveQueuedMessageArgsSchema,
  ReorderQueuedMessageArgsSchema,
  ResumeQueueArgsSchema,
  SendQueuedMessageNowArgsSchema,
  StartGenerationArgsSchema,
  SteerGenerationArgsSchema,
  settledCopiedAssistantMessage,
  stampSharedReply,
  upsertMessageAttachments,
  upsertParticipant,
} from "#mutations/ai/index";
import {
  AppConversationEngagementSignalSchema,
  appConversationClientMutators,
} from "#mutations/appConversation";
import {
  APP_STREAM_MARK_SEEN_MAX_STREAMS,
  AppStreamAvatarToolkitSlugSchema,
  AppStreamAvatarUrlSchema,
  AppStreamNameSchema,
  appStreamClientMutators,
} from "#mutations/appStream";
import { circleAgentMutators } from "#mutations/circleAgent";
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
  AddFavouriteArgsSchema,
  type FavouriteTarget,
  FavouriteTargetSchema,
  favouriteClientMutators,
  RemoveFavouriteArgsSchema,
  ReorderFavouriteArgsSchema,
} from "#mutations/favourite";
import { integrationsClientMutators } from "#mutations/integrations";
import {
  findLockedAccessiblePost,
  findLockedAccessiblePostWithTeam,
  findLockedAccessibleTeamById,
  findLockedAccessibleTeamBySlug,
  findLockedCommentPost,
  findLockedDeletablePostByTeamSlug,
  findLockedOwnedPostByTeamSlug,
} from "#mutations/lockedEntities";
import { lockPostMentionParticipants, lockPostRow } from "#mutations/locking";
import {
  memberClientMutators,
  SETUP_ITEM_SLUGS,
  type SetupItemSlug,
  SetupItemSlugSchema,
} from "#mutations/member";
import { messageCoreClientMutators } from "#mutations/message";
import { messageReadStateClientMutators } from "#mutations/message.readState";
import { messageReactionClientMutators } from "#mutations/messageReaction";
import { notificationsClientMutators } from "#mutations/notifications";
import {
  CircleAgentModelArgsSchema,
  orgClientMutators,
  requireWorkspaceAdmin,
} from "#mutations/org";
import {
  AddPanelTabArgsSchema,
  PANEL_TAB_LIMIT,
  PANEL_TAB_TITLE_MAX_LENGTH,
  panelTabClientMutators,
  RemovePanelTabArgsSchema,
  RenamePanelTabArgsSchema,
  ReorderPanelTabArgsSchema,
} from "#mutations/panelTab";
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
import { searchesClientMutators } from "#mutations/searches";
import { ConfirmSlackCirclesArgsSchema, slackImportClientMutators } from "#mutations/slackImport";
import {
  CircleDescriptionSchema,
  freeCircleSlug,
  TEAM_DESCRIPTION_MAX_LENGTH,
  teamClientMutators,
} from "#mutations/team";
import {
  AddTeamBookmarkArgsSchema,
  MoveTeamBookmarkArgsSchema,
  RemoveTeamBookmarkArgsSchema,
  teamBookmarkClientMutators,
  UpdateTeamBookmarkArgsSchema,
} from "#mutations/teamBookmark";
import {
  type TeamNotificationMode,
  type TeamNotificationMutePreset,
  teamMemberClientMutators,
} from "#mutations/teamMember";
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
};

const __clientMutators = {
  ai: aiClientMutators,
  appConversation: appConversationClientMutators,
  appStream: appStreamClientMutators,
  comment: commentClientMutators,
  commentReaction: commentReactionClientMutators,
  conversationNudges: conversationNudgeClientMutators,
  customEmoji: customEmojiClientMutators,
  decision: decisionClientMutators,
  favourite: favouriteClientMutators,
  integrations: integrationsClientMutators,
  member: memberClientMutators,
  message: messageClientMutators,
  messageReaction: messageReactionClientMutators,
  notifications: notificationsClientMutators,
  org: orgClientMutators,
  panelTab: panelTabClientMutators,
  post: postClientMutators,
  postDraft: postDraftClientMutators,
  postReaction: postReactionClientMutators,
  poll: pollClientMutators,
  searches: searchesClientMutators,
  slackImport: slackImportClientMutators,
  team: teamClientMutators,
  teamBookmark: teamBookmarkClientMutators,
  teamMember: teamMemberClientMutators,
  videoMomentReaction: videoMomentReactionClientMutators,
  workspaceIntegrations: workspaceIntegrationsClientMutators,
};

export type ClientMutatorsUntouched = typeof __clientMutators;

export const clientMutators = defineMutators(__clientMutators);
export { TimeZoneSchema } from "#mutations/member";
export {
  findLockedPoll,
  PollDeadlineArgsSchema,
  PollIdArgsSchema,
  PollResponseArgsSchema,
  pollClientMutators,
} from "#mutations/poll";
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
  aiClientMutators,
  aiClientToolMutators,
  aiCopyClientMutators,
  aiExecuteClientMutators,
  aiReactionClientMutators,
  aiShareClientMutators,
  appConversationClientMutators,
  appStreamClientMutators,
  areAttachmentsFinalizedFor,
  assertCommentDeletable,
  assistantPlaceholderMessage,
  bumpSharedParticipants,
  CircleAgentModelArgsSchema,
  CircleDescriptionSchema,
  COMPACT_COMMAND_TEXT,
  CompactConversationArgsSchema,
  ConfirmSlackCirclesArgsSchema,
  ContinueGenerationArgsSchema,
  CopyConversationArgsSchema,
  CreateVideoMomentReactionArgsSchema,
  chatConversationTitle,
  circleAgentMutators,
  commentReactionClientMutators,
  compactCommandContent,
  consumeBankedCompaction,
  conversationNudgeClientMutators,
  customEmojiClientMutators,
  DecideArgsSchema,
  DecisionAnchorReplyNotFoundError,
  DecisionPostNotFoundError,
  DecisionRemovalTargetChangedError,
  DeleteVideoMomentReactionArgsSchema,
  DisconnectWorkspaceIntegrationArgsSchema,
  DismissConversationNudgeArgsSchema,
  DismissPostLinkArgsSchema,
  DismissPostResourceArgsSchema,
  decisionClientMutators,
  EnqueueCompactionArgsSchema,
  EnqueueMessageArgsSchema,
  ExecutePostArgsSchema,
  ExecutePostNotFoundError,
  executeConversationTitle,
  type FavouriteTarget,
  FavouriteTargetSchema,
  favouriteClientMutators,
  findLockedAccessiblePost,
  findLockedAccessiblePostWithTeam,
  findLockedAccessibleTeamById,
  findLockedAccessibleTeamBySlug,
  findLockedCommentPost,
  findLockedDeletablePostByTeamSlug,
  findLockedOwnedPostByTeamSlug,
  freeCircleSlug,
  GENERATION_REQUEST_STALE_MS,
  type GenerationLifecycleFields,
  guardCompactable,
  ImportWindowNotAllowedError,
  insertCompactionRows,
  insertSteerRows,
  integrationsClientMutators,
  isFinalizedAttachmentFor,
  isGenerationActive,
  isValidPositionKey,
  LinkCircleConnectorArgsSchema,
  LinkWorkspaceConnectorArgsSchema,
  lastPendingQueuedPosition,
  lockPostMentionParticipants,
  lockPostRow,
  MANUAL_COMPACTION_STALE_MS,
  MAX_COPY_EVENTS,
  MAX_MESSAGE_ATTACHMENT_BYTES,
  MarkManyAsReadSchema,
  type MessageAttachmentFile,
  MoveTeamBookmarkArgsSchema,
  memberClientMutators,
  messageAttachmentAnalytics,
  messageReactionClientMutators,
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
  postClientMutators,
  postDraftClientMutators,
  postReactionClientMutators,
  type ReimportedConnectorLink,
  RejectClientToolArgsSchema,
  RemoveDecisionArgsSchema,
  RemoveFavouriteArgsSchema,
  RemoveMessageReactionArgsSchema,
  RemovePanelTabArgsSchema,
  RemoveQueuedMessageArgsSchema,
  RemoveTeamBookmarkArgsSchema,
  RenamePanelTabArgsSchema,
  ReorderFavouriteArgsSchema,
  ReorderPanelTabArgsSchema,
  ReorderQueuedMessageArgsSchema,
  RestorePostResourceArgsSchema,
  ResumeQueueArgsSchema,
  requireWorkspaceAdmin,
  resolveAppendPosition,
  resolveBetweenPosition,
  SETUP_ITEM_SLUGS,
  SendQueuedMessageNowArgsSchema,
  SetConnectorCommentBackArgsSchema,
  SetConnectorHistoryDaysArgsSchema,
  type SetupItemSlug,
  SetupItemSlugSchema,
  StartGenerationArgsSchema,
  SteerGenerationArgsSchema,
  searchesClientMutators,
  settledCopiedAssistantMessage,
  slackImportClientMutators,
  stampSharedReply,
  TEAM_DESCRIPTION_MAX_LENGTH,
  type TeamNotificationMode,
  type TeamNotificationMutePreset,
  teamBookmarkClientMutators,
  teamClientMutators,
  teamMemberClientMutators,
  UnlinkCircleConnectorArgsSchema,
  UnlinkWorkspaceConnectorArgsSchema,
  UpdateTeamBookmarkArgsSchema,
  upsertMessageAttachments,
  upsertParticipant,
  videoMomentReactionClientMutators,
  workspaceIntegrationsClientMutators,
};
