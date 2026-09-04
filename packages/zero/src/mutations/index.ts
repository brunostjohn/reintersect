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
  assistantPlaceholderMessage,
  CopyConversationArgsSchema,
  ExecutePostArgsSchema,
  ExecutePostNotFoundError,
  executeConversationTitle,
  GENERATION_REQUEST_STALE_MS,
  type GenerationLifecycleFields,
  isGenerationActive,
  MAX_COPY_EVENTS,
  PosthogSessionIdSchema,
  RejectClientToolArgsSchema,
  RemoveMessageReactionArgsSchema,
  StartGenerationArgsSchema,
  settledCopiedAssistantMessage,
} from "#mutations/ai/index";
import { commentCoreClientMutators } from "#mutations/comment";
import { commentSubscriptionClientMutators } from "#mutations/comment.subscription";
import {
  commentWatermarkClientMutators,
  MarkManyAsReadSchema,
} from "#mutations/comment.watermarks";
import { commentReactionClientMutators } from "#mutations/commentReaction";
import {
  DecideArgsSchema,
  DecisionAnchorReplyNotFoundError,
  DecisionPostNotFoundError,
  DecisionRemovalTargetChangedError,
  decisionClientMutators,
  RemoveDecisionArgsSchema,
} from "#mutations/decision";
import { integrationsClientMutators } from "#mutations/integrations";
import {
  findLockedAccessiblePost,
  findLockedAccessiblePostWithTeam,
  findLockedAccessibleTeamById,
  findLockedAccessibleTeamBySlug,
  findLockedCommentPost,
  findLockedOwnedPostByTeamSlug,
} from "#mutations/lockedEntities";
import { lockPostMentionParticipants, lockPostRow } from "#mutations/locking";
import { memberClientMutators } from "#mutations/member";
import { messageClientMutators } from "#mutations/message";
import { messageReactionClientMutators } from "#mutations/messageReaction";
import {
  resolvePostNotificationPreference,
  resolveThreadNotificationMute,
} from "#mutations/notificationPreferences";
import { notificationsClientMutators } from "#mutations/notifications";
import { orgClientMutators } from "#mutations/org";
import { postClientMutators } from "#mutations/post";
import { postDraftClientMutators } from "#mutations/postDraft";
import { postReactionClientMutators } from "#mutations/postReaction";
import { searchesClientMutators } from "#mutations/searches";
import {
  CircleDescriptionSchema,
  TEAM_DESCRIPTION_MAX_LENGTH,
  teamClientMutators,
} from "#mutations/team";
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
} from "#mutations/types";
import {
  DisconnectWorkspaceIntegrationArgsSchema,
  workspaceIntegrationsClientMutators,
} from "#mutations/workspaceIntegrations";

export const commentClientMutators = {
  ...commentCoreClientMutators,
  ...commentSubscriptionClientMutators,
  ...commentWatermarkClientMutators,
};

const __clientMutators = {
  ai: aiClientMutators,
  comment: commentClientMutators,
  commentReaction: commentReactionClientMutators,
  decision: decisionClientMutators,
  integrations: integrationsClientMutators,
  member: memberClientMutators,
  message: messageClientMutators,
  messageReaction: messageReactionClientMutators,
  notifications: notificationsClientMutators,
  org: orgClientMutators,
  post: postClientMutators,
  postDraft: postDraftClientMutators,
  postReaction: postReactionClientMutators,
  searches: searchesClientMutators,
  team: teamClientMutators,
  teamMember: teamMemberClientMutators,
  workspaceIntegrations: workspaceIntegrationsClientMutators,
};

export type ClientMutatorsUntouched = typeof __clientMutators;

export const clientMutators = defineMutators(__clientMutators);

export {
  AddMessageReactionArgsSchema,
  AGENT_MESSAGE_SCHEMA_VERSION,
  aiClientMutators,
  aiClientToolMutators,
  aiCopyClientMutators,
  aiExecuteClientMutators,
  aiReactionClientMutators,
  aiShareClientMutators,
  assistantPlaceholderMessage,
  CircleDescriptionSchema,
  CopyConversationArgsSchema,
  commentReactionClientMutators,
  DecideArgsSchema,
  DecisionAnchorReplyNotFoundError,
  DecisionPostNotFoundError,
  DecisionRemovalTargetChangedError,
  DisconnectWorkspaceIntegrationArgsSchema,
  decisionClientMutators,
  ExecutePostArgsSchema,
  ExecutePostNotFoundError,
  executeConversationTitle,
  findLockedAccessiblePost,
  findLockedAccessiblePostWithTeam,
  findLockedAccessibleTeamById,
  findLockedAccessibleTeamBySlug,
  findLockedCommentPost,
  findLockedOwnedPostByTeamSlug,
  GENERATION_REQUEST_STALE_MS,
  type GenerationLifecycleFields,
  integrationsClientMutators,
  isGenerationActive,
  lockPostMentionParticipants,
  lockPostRow,
  MAX_COPY_EVENTS,
  MarkManyAsReadSchema,
  memberClientMutators,
  messageClientMutators,
  messageReactionClientMutators,
  notificationsClientMutators,
  orgClientMutators,
  PosthogSessionIdSchema,
  type PostNotificationPreference,
  type PostNotificationPreferenceAction,
  PostNotificationPreferenceActionSchema,
  PostNotificationPreferenceSchema,
  postClientMutators,
  postDraftClientMutators,
  postReactionClientMutators,
  RejectClientToolArgsSchema,
  RemoveDecisionArgsSchema,
  RemoveMessageReactionArgsSchema,
  resolvePostNotificationPreference,
  resolveThreadNotificationMute,
  StartGenerationArgsSchema,
  searchesClientMutators,
  settledCopiedAssistantMessage,
  TEAM_DESCRIPTION_MAX_LENGTH,
  type TeamNotificationMode,
  type TeamNotificationMutePreset,
  teamClientMutators,
  teamMemberClientMutators,
  workspaceIntegrationsClientMutators,
};
