import type { AnalyticsProduct } from "@reintersect/effect/product";
import type { clientMutators } from "#mutations/index";
import { definePermissions } from "@reintersect/database/zero";
import { schema } from "#schema";

export { schema };

export type SessionContext = {
  product?: AnalyticsProduct;
  memberId: string;
  orgId: string;
  userId: string;
};

/**
 * Pins Zero's `DefaultTypes` to the app schema and session context so
 * `DefaultSchema` / `DefaultContext` resolve concretely for every consumer.
 *
 * The augmentation targets `@reintersect/database/zero` (a source barrel
 * re-exporting `@rocicorp/zero`) rather than `@rocicorp/zero` directly:
 * pnpm materialises peer-variant instances of `@rocicorp/zero`, and the
 * database package's instance is the one every consumer's types flow
 * through. Augmenting through the re-export merges into that instance.
 */
declare module "@reintersect/database/zero" {
  interface DefaultTypes {
    schema: Schema;
    context: SessionContext;
  }
}

export { builder } from "#builder";

export const permissions = definePermissions(schema, () => ({}));

export type Schema = typeof schema;

export type Mutators = typeof clientMutators;

export type { ClientMutatorsUntouched, SetupItemSlug } from "#mutations/index";
export type {
  ActivityItemByIdRow,
  ActivityItemRow,
  ActivityNeedsYouCountRow,
  AgentConversationFilter,
  AgentToolApprovalsResult,
  AppDetailResult,
  AppInvocationsOpenResult,
  AppInvocationsOpenRow,
  AppInvocationsPublicPendingResult,
  AppInvocationsPublicPendingRow,
  AppStreamLogEntryResult,
  AppStreamLogRow,
  CallDebriefResult,
  CallDebriefSourcesResult,
  CallRecapChatMessageRow,
  CallRecapSegmentRow,
  CircleChatBoardRow,
  CircleChatCardRow,
  CircleChatCatchUpRow,
  CircleChatConversationByIdRow,
  CircleChatConversationRow,
  CircleChatFileRow,
  CircleChatLinkRow,
  CircleChatMembershipRow,
  CircleChatNudgeRow,
  CircleChatPaneEventByKeyRow,
  CircleChatPaneEventRow,
  CircleChatStatusRow,
  CircleChatStreamEntryRow,
  CircleChatStreamRow,
  CircleDiscoverRow,
  CircleMemberPageRow,
  ConnectRosterPageRow,
  CustomEmojiPageRow,
  DmFollowUpsResult,
  DmJointDecisionRow,
  DmJointDecisionsResult,
  DmMoveRequestsResult,
  DmNextCallResult,
  DmNextCallRow,
  DmPairMemoriesResult,
  DmPairStateResult,
  DmPromiseResult,
  DmPromisesResult,
  DmSharedAgentChatRow,
  DmSharedAgentChatsResult,
  DmSharedCircleRow,
  DmSharedCirclesResult,
  DmWaitingConversationRow,
  DmWaitingConversationsResult,
  HomeAroundCircleRow,
  HomeBriefAgentMessageRow,
  HomeBriefAgentMessageSource,
  HomeBriefMessageRow,
  HomeBriefMessageSource,
  HomeBriefReplyOutcome,
  HomeBriefRow,
  HomeBriefSourceRow,
  HomeRiverAgentRunRow,
  HomeRiverItemRow,
  HomeRiverStatusChangeRow,
  HomeSinceAgentRun,
  HomeSinceAgentRunRow,
  HomeSinceStatusChange,
  HomeSinceStatusChangeRow,
  HomeStateRow,
  IntegrationBlockMirrorResult,
  IntegrationBlockResult,
  IntegrationBlockTalliesResult,
  IntegrationBlockViewerValuesResult,
  MemberRoleFilter,
  MyAppInstallsResult,
  MyAppsResult,
  MyCirclesResult,
  MyMcpConnectionsResult,
  MyUnreadMentionsResult,
  RecentParticipantsResult,
  ReferenceContextRow,
  WaitingOnMeResult,
  WorkspaceAppInstallsResult,
  WorkspaceInvitationPageRow,
  WorkspaceMcpConnectorsResult,
  WorkspaceMemberPageRow,
} from "#queries/index";
export {
  CHAT_IMPORT_FOLDS_MAX,
  CHAT_IMPORT_GROUPS_MAX,
  clientMutators as mutators,
  SETUP_ITEM_SLUGS,
  SetupItemSlugSchema,
  TEAM_DESCRIPTION_MAX_LENGTH,
} from "#mutations/index";
export {
  ACTIVITY_PAGE_SIZE,
  AGENT_CONVERSATION_EVENTS_PAGE_SIZE,
  AGENT_CONVERSATION_FILTER_COUNT_LIMIT,
  AGENT_CONVERSATION_MESSAGES_LIMIT,
  AGENT_CONVERSATIONS_PAGE_SIZE,
  AGENT_SIDEBAR_CONVERSATIONS_PAGE_SIZE,
  APP_CONVERSATIONS_PAGE_SIZE,
  APP_STREAM_LOG_PAGE_SIZE,
  APP_STREAM_LOG_STREAMS_MAX,
  APP_VERSIONS_LIMIT,
  CALL_DEBRIEF_SOURCES_MAX,
  CALL_RECAP_CHAT_PAGE_SIZE,
  CALL_RECAP_CITED_SEGMENTS_MAX,
  CALL_RECAP_TRANSCRIPT_PAGE_SIZE,
  CIRCLE_CHAT_PAGE_SIZE,
  CIRCLE_CHAT_PANE_PAGE_SIZE,
  CIRCLE_DISCOVER_EXCLUDE_MAX,
  CIRCLE_FEED_MOBILE_PAGE_SIZE,
  CIRCLE_FEED_PAGE_SIZE,
  CIRCLE_FILES_PAGE_SIZE,
  CIRCLE_LINKS_PAGE_SIZE,
  CIRCLE_MEMBERS_PAGE_SIZE,
  CIRCLE_PARTICIPANT_TEAMS_MAX,
  CIRCLES_DISCOVER_PAGE_SIZE,
  CONNECT_ROSTER_LIMIT_MAX,
  CONNECT_ROSTER_PAGE_SIZE,
  CONVERSATION_EVENTS_PAGE_SIZE,
  CONVERSATIONS_PAGE_SIZE,
  CUSTOM_EMOJI_PAGE_SIZE,
  DM_MESSAGES_PAGE_SIZE,
  EXCLUDED_APP_STREAMS_MAX,
  getActivityNeedsYouPageQuery,
  getAgentChainItemDetailQuery,
  getAgentChainItemsQuery,
  getAgentConversationEventPageQuery,
  getAgentConversationOpenQueries,
  getAgentConversationsFilterCountQuery,
  getAgentConversationsPageQuery,
  getAgentSidebarConversationsPageQuery,
  getAgentTurnTextSegmentsQuery,
  getAppConversationPageQuery,
  getAppStreamLogPageQuery,
  getCallRecapChatPageQuery,
  getCallRecapTranscriptPageQuery,
  getChatArchivePageQuery,
  getCircleChatConversationsPageQuery,
  getCircleChatFilesPageQuery,
  getCircleChatLinksPageQuery,
  getCircleChatPaneEventsPageQuery,
  getCircleChatStreamPageQuery,
  getCircleFeedPageQuery,
  getCircleMembersCountQuery,
  getCircleMembersPageQuery,
  getCirclesDiscoverPageQuery,
  getConnectRosterPageQuery,
  getConversationEventPageQuery,
  getCustomEmojiPageQuery,
  getDmMessagesPageQuery,
  getHostedCircleFeedPageQuery,
  getInitialActivityNeedsYouQuery,
  getInitialAgentConversationEventPageQuery,
  getInitialAgentConversationMessagesQuery,
  getInitialAgentConversationsPageQuery,
  getInitialAgentSidebarConversationsPageQuery,
  getInitialAppConversationPageQuery,
  getInitialCircleFeedQuery,
  getInitialConversationEventPageQuery,
  getInitialDmMessagesQuery,
  getInitialNotificationsPageQuery,
  getInitialPeopleEveryoneQuery,
  getMyPublicLinksPageQuery,
  getMyPublicRecapsPageQuery,
  getNotificationsPageQuery,
  getPeopleEveryonePageQuery,
  getWorkspaceInvitesPageQuery,
  getWorkspaceMembersCountQuery,
  getWorkspaceMembersPageQuery,
  getWorkspacePublicLinksPageQuery,
  HOME_AROUND_APP_CONVERSATIONS_PER_STREAM,
  HOME_AROUND_ENTRIES_PER_CIRCLE,
  HOME_RIVER_AGENT_RUNS_LIMIT,
  HOME_RIVER_ITEMS_LIMIT,
  HOME_RIVER_STATUS_CHANGES_LIMIT,
  HOME_SINCE_AGENT_RUNS_LIMIT,
  HOME_SINCE_STATUS_CHANGES_LIMIT,
  homeBriefSourceRowsOf,
  homeSinceEvents,
  isLiveAppInvocation,
  MEMBER_COUNT_LIMIT,
  NOTIFICATIONS_PAGE_SIZE,
  PEOPLE_EVERYONE_PAGE_SIZE,
  PUBLIC_LINKS_PAGE_SIZE,
  queries,
  SLACK_ARCHIVE_PAGE_SIZE,
  SLACK_THREAD_REPLY_LIMIT,
  WORKSPACE_INVITES_PAGE_SIZE,
  WORKSPACE_MEMBERS_PAGE_SIZE,
} from "#queries/index";
