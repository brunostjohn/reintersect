import type { AgentConversationFilter, PaginationDir, TimeStartRow } from "#helpers/index";
import { type DefaultSchema, defineQueries, type QueryRegistry } from "@reintersect/database/zero";
import { AGENT_CONVERSATION_PIN_LIMIT } from "#mutations/agentConversationPin";
import { ACTIVITY_PAGE_SIZE, activityQueries } from "#queries/activity";
import { agentAppPreviewQueries } from "#queries/agentAppPreviews";
import { agentEnvironmentVariableQueries } from "#queries/agentEnvironmentVariables";
import { aiQueries } from "#queries/ai";
import { appInstallQueries } from "#queries/appInstalls";
import { appInvocationQueries } from "#queries/appInvocations";
import { appStreamQueries } from "#queries/appStreams";
import { appQueries } from "#queries/apps";
import { callDebriefQueries } from "#queries/callDebrief";
import { callRecapQueries } from "#queries/callRecap";
import { callQueries } from "#queries/calls";
import { chatArchiveQueries } from "#queries/chatArchive";
import { chatImportQueries } from "#queries/chatImports";
import { circleAgentNotepadQueries, proactiveReadQueries } from "#queries/circleAgentNotepad";
import { circleChatQueries } from "#queries/circleChat";
import { circleChatLinkQueries } from "#queries/circleChatLinks";
import { circleQueries } from "#queries/circles";
import { circleDiscoverQueries } from "#queries/circlesDiscover";
import { citationQueries } from "#queries/citations";
import { connectQueries } from "#queries/connect";
import { connectorResourceQueries } from "#queries/connectorResources";
import { conversationNudgeQueries } from "#queries/conversationNudges";
import { customEmojiQueries } from "#queries/customEmoji";
import { decisionQueries } from "#queries/decisions";
import { developerQueries } from "#queries/developer";
import { dmContextQueries } from "#queries/dmContext";
import { dmExtrasQueries } from "#queries/dmExtras";
import { editorDraftQueries } from "#queries/editorDrafts";
import { eventQueries } from "#queries/events";
import { externalWaitQueries } from "#queries/externalWaits";
import { favouriteQueries } from "#queries/favourites";
import { fileQueries } from "#queries/files";
import { homeQueries } from "#queries/home";
import { hostedBlockQueries } from "#queries/hostedBlocks";
import { integrationBlockMirrorQueries } from "#queries/integrationBlockMirrors";
import { integrationBlockQueries } from "#queries/integrationBlocks";
import { integrationQueries } from "#queries/integrations";
import { agentToolApprovalQueries, mcpConnectionQueries, mcpConnectorQueries } from "#queries/mcp";
import { memberProfileQueries } from "#queries/memberProfile";
import { memoryQueries } from "#queries/memories";
import { modelPoolQueries } from "#queries/modelPool";
import { mySearches, mySearchHistory } from "#queries/mySearches";
import { notificationQueries } from "#queries/notifications";
import { orgQueries } from "#queries/orgs";
import { panelTabQueries } from "#queries/panelTabs";
import { personQueries } from "#queries/people";
import { personIdentityQueries } from "#queries/persons";
import { pollQueries } from "#queries/polls";
import { postDraftQueries } from "#queries/postDrafts";
import { postQueries } from "#queries/posts";
import { publicLinkQueries } from "#queries/publicLinks";
import { referenceContextQueries } from "#queries/referenceContexts";
import { repliesQueries } from "#queries/replies";
import { reviewCommentQueries } from "#queries/reviewComments";
import { storyQueries } from "#queries/stories";
import { teamBookmarkQueries } from "#queries/teamBookmarks";
import { videoAssetQueries, videoMomentReactionQueries } from "#queries/videos";
import { voiceQueries } from "#queries/voice";

export type { AgentAppPreviewsResult } from "#queries/agentAppPreviews";
export type { AgentMessagesByIdsResult } from "#queries/ai";
export type { MyAppInstallsResult, WorkspaceAppInstallsResult } from "#queries/appInstalls";
export type {
  CircleAgentNoteRow,
  CircleAgentRoutineRow,
  CircleAgentWatchRow,
  ProactiveReadGrantRow,
} from "#queries/circleAgentNotepad";
export type { CustomEmojiPageRow } from "#queries/customEmoji";
export type {
  DmJointDecisionRow,
  DmJointDecisionsResult,
  DmNextCallResult,
  DmNextCallRow,
  DmSharedAgentChatRow,
  DmSharedAgentChatsResult,
  DmSharedCircleRow,
  DmSharedCirclesResult,
  DmWaitingConversationRow,
  DmWaitingConversationsResult,
} from "#queries/dmContext";
export type {
  DmFollowUpsResult,
  DmMoveRequestsResult,
  DmPairMemoriesResult,
  DmPairStateResult,
  DmPromiseResult,
  DmPromisesResult,
} from "#queries/dmExtras";
export type {
  WorkspaceModelAccountRow,
  WorkspaceModelPoolStatusResult,
  WorkspaceModelShareRow,
} from "#queries/modelPool";
export type {
  MemberRoleFilter,
  WorkspaceInvitationPageRow,
  WorkspaceMemberPageRow,
} from "#queries/orgs";
export type { DmMessagesByIdsResult } from "#queries/people";
export {
  ACTIVITY_PAGE_SIZE,
  type ActivityItemByIdRow,
  type ActivityItemRow,
  type ActivityNeedsYouCountRow,
} from "#queries/activity";
export {
  type AppInvocationsOpenResult,
  type AppInvocationsOpenRow,
  type AppInvocationsPublicPendingResult,
  type AppInvocationsPublicPendingRow,
  isLiveAppInvocation,
} from "#queries/appInvocations";
export {
  APP_STREAM_LOG_PAGE_SIZE,
  APP_STREAM_LOG_STREAMS_MAX,
  type AppStreamLogEntryResult,
  type AppStreamLogRow,
  EXCLUDED_APP_STREAMS_MAX,
} from "#queries/appStreams";
export { APP_VERSIONS_LIMIT, type AppDetailResult, type MyAppsResult } from "#queries/apps";
export {
  CALL_DEBRIEF_SOURCES_MAX,
  type CallDebriefResult,
  type CallDebriefSourcesResult,
} from "#queries/callDebrief";
export {
  CALL_RECAP_CITED_SEGMENTS_MAX,
  CALL_RECAP_VOICE_SEGMENTS_MAX,
  CALL_RECAP_VOICES_MAX,
  type CallRecapChatMessageRow,
  type CallRecapSegmentRow,
  type CallRecapVoiceSegmentsResult,
} from "#queries/callRecap";
export {
  CIRCLE_BOARD_LIMIT,
  CIRCLE_CATCH_UP_LIMIT,
  CIRCLE_CHAT_PAGE_SIZE,
  CIRCLE_CHAT_PANE_PAGE_SIZE,
  CIRCLE_FILES_PAGE_SIZE,
  type CircleChatBoardRow,
  type CircleChatCardRow,
  type CircleChatCatchUpRow,
  type CircleChatConversationByIdRow,
  type CircleChatConversationRow,
  type CircleChatFileRow,
  type CircleChatMembershipRow,
  type CircleChatNudgeRow,
  type CircleChatPaneEventByKeyRow,
  type CircleChatPaneEventRow,
  type CircleChatRecentCardRow,
  type CircleChatRelatedCardRow,
  type CircleChatStatusRow,
  type CircleChatStreamCardRow,
  type CircleChatStreamEntryRow,
  type CircleChatStreamRow,
  CONVERSATIONS_PAGE_SIZE,
  RECENT_CARDS_LIMIT,
} from "#queries/circleChat";
export { CIRCLE_LINKS_PAGE_SIZE, type CircleChatLinkRow } from "#queries/circleChatLinks";
export {
  CIRCLE_PARTICIPANT_TEAMS_MAX,
  type CircleMemberPageRow,
  type MyCirclesResult,
  type MyUnreadMentionsResult,
  type RecentParticipantsResult,
  type WaitingOnMeResult,
} from "#queries/circles";
export { CIRCLE_DISCOVER_EXCLUDE_MAX, type CircleDiscoverRow } from "#queries/circlesDiscover";
export {
  CONNECT_ROSTER_LIMIT_MAX,
  CONNECT_ROSTER_PAGE_SIZE,
  type ConnectRosterPageRow,
  type ReintersectRosterPageRow,
} from "#queries/connect";
export {
  type CircleStagedMessageRow,
  type DirectStagedMessageRow,
  STAGED_MESSAGES_LIMIT,
} from "#queries/stagedMessages";
export {
  STORY_FOR_CONVERSATION_LIMIT,
  STORY_MOMENTS_LIMIT,
  STORY_PHASE_CHANGE_LIMIT,
  STORY_REACTIONS_LIMIT,
  STORY_SETTLED_LIMIT,
  STORY_TIMELINE_STORIES_LIMIT,
  STORY_WAITING_PEOPLE_LIMIT,
  type StoryActivityDayRow,
  type StoryAgentRunRow,
  type StoryBriefResult,
  type StoryByIdResult,
  type StoryForConversationRow,
  type StoryGuidanceRow,
  type StoryHistoryMomentRow,
  type StoryListView,
  type StoryPageRow,
  type StoryPhaseChangeRow,
  type StoryReactionRow,
  type StoryReferenceResult,
  type StoryRevisionRow,
  type StoryRunMessageRow,
  type StorySettledRow,
  type StorySourceRow,
  type StoryTimelineMomentRow,
  type StoryTimelineMomentsRow,
  type StoryWaitingPersonRow,
} from "#queries/stories";

type QueryDefinitionTree = {
  activity: typeof activityQueries;
  agentAppPreviews: typeof agentAppPreviewQueries;
  agentEnvironmentVariables: typeof agentEnvironmentVariableQueries;
  agentToolApprovals: typeof agentToolApprovalQueries;
  ai: typeof aiQueries;
  appInstalls: typeof appInstallQueries;
  appInvocations: typeof appInvocationQueries;
  apps: typeof appQueries;
  calls: typeof callQueries & typeof callDebriefQueries;
  callRecap: typeof callRecapQueries;
  appStreams: typeof appStreamQueries;
  citations: typeof citationQueries;
  circles: typeof circleQueries & typeof circleDiscoverQueries;
  circleAgentNotepad: typeof circleAgentNotepadQueries;
  circleChat: typeof circleChatQueries;
  circleChatLinks: typeof circleChatLinkQueries;
  connect: typeof connectQueries;
  connectorResources: typeof connectorResourceQueries;
  conversation: typeof externalWaitQueries;
  conversationNudges: typeof conversationNudgeQueries;
  customEmoji: typeof customEmojiQueries;
  decisions: typeof decisionQueries;
  dmContext: typeof dmContextQueries;
  dmExtras: typeof dmExtrasQueries;
  drafts: typeof editorDraftQueries;
  orgs: typeof orgQueries;
  panelTabs: typeof panelTabQueries;
  people: typeof personQueries & typeof personIdentityQueries;
  postDrafts: typeof postDraftQueries;
  reviewComments: typeof reviewCommentQueries;
  posts: typeof postQueries;
  publicLinks: typeof publicLinkQueries;
  polls: typeof pollQueries;
  referenceContexts: typeof referenceContextQueries;
  searches: typeof mySearches;
  searchHistory: typeof mySearchHistory;
  stories: typeof storyQueries;
  notifications: typeof notificationQueries;
  replies: typeof repliesQueries;
  teamBookmarks: typeof teamBookmarkQueries;
  events: typeof eventQueries;
  favourites: typeof favouriteQueries;
  files: typeof fileQueries;
  home: typeof homeQueries;
  developer: typeof developerQueries;
  hostedBlocks: typeof hostedBlockQueries;
  integrationBlocks: typeof integrationBlockQueries;
  integrationBlockMirrors: typeof integrationBlockMirrorQueries;
  integrations: typeof integrationQueries;
  memberProfile: typeof memberProfileQueries;
  mcpConnections: typeof mcpConnectionQueries;
  mcpConnectors: typeof mcpConnectorQueries;
  memories: typeof memoryQueries;
  modelPool: typeof modelPoolQueries;
  proactiveReads: typeof proactiveReadQueries;
  videoAssets: typeof videoAssetQueries;
  videoMomentReactions: typeof videoMomentReactionQueries;
  voice: typeof voiceQueries;
  chatArchive: typeof chatArchiveQueries;
  chatImports: typeof chatImportQueries;
};

export const queries: QueryRegistry<QueryDefinitionTree, DefaultSchema> = defineQueries({
  activity: activityQueries,
  agentAppPreviews: agentAppPreviewQueries,
  agentEnvironmentVariables: agentEnvironmentVariableQueries,
  agentToolApprovals: agentToolApprovalQueries,
  ai: aiQueries,
  appInstalls: appInstallQueries,
  appInvocations: appInvocationQueries,
  apps: appQueries,
  calls: { ...callQueries, ...callDebriefQueries },
  callRecap: callRecapQueries,
  appStreams: appStreamQueries,
  citations: citationQueries,
  circles: { ...circleQueries, ...circleDiscoverQueries },
  circleAgentNotepad: circleAgentNotepadQueries,
  circleChat: circleChatQueries,
  circleChatLinks: circleChatLinkQueries,
  connect: connectQueries,
  connectorResources: connectorResourceQueries,
  conversation: externalWaitQueries,
  conversationNudges: conversationNudgeQueries,
  customEmoji: customEmojiQueries,
  decisions: decisionQueries,
  dmContext: dmContextQueries,
  dmExtras: dmExtrasQueries,
  drafts: editorDraftQueries,
  orgs: orgQueries,
  panelTabs: panelTabQueries,
  people: { ...personQueries, ...personIdentityQueries },
  postDrafts: postDraftQueries,
  reviewComments: reviewCommentQueries,
  posts: postQueries,
  publicLinks: publicLinkQueries,
  polls: pollQueries,
  referenceContexts: referenceContextQueries,
  searches: mySearches,
  searchHistory: mySearchHistory,
  stories: storyQueries,
  notifications: notificationQueries,
  replies: repliesQueries,
  teamBookmarks: teamBookmarkQueries,
  events: eventQueries,
  favourites: favouriteQueries,
  files: fileQueries,
  home: homeQueries,
  developer: developerQueries,
  hostedBlocks: hostedBlockQueries,
  integrationBlocks: integrationBlockQueries,
  integrationBlockMirrors: integrationBlockMirrorQueries,
  integrations: integrationQueries,
  memberProfile: memberProfileQueries,
  mcpConnections: mcpConnectionQueries,
  mcpConnectors: mcpConnectorQueries,
  memories: memoryQueries,
  modelPool: modelPoolQueries,
  proactiveReads: proactiveReadQueries,
  videoAssets: videoAssetQueries,
  videoMomentReactions: videoMomentReactionQueries,
  voice: voiceQueries,
  chatArchive: chatArchiveQueries,
  chatImports: chatImportQueries,
});

export type {
  ConversationExternalWaitsResult,
  PersonExternalWaitsResult,
} from "#queries/externalWaits";
export type { IntegrationBlockMirrorResult } from "#queries/integrationBlockMirrors";
export type {
  IntegrationBlockResult,
  IntegrationBlockTalliesResult,
  IntegrationBlockViewerValuesResult,
} from "#queries/integrationBlocks";
export type {
  AgentToolApprovalsResult,
  MyMcpConnectionsResult,
  WorkspaceMcpConnectorsResult,
} from "#queries/mcp";
export {
  VOICE_MEMO_PREVIEW_SEGMENTS_MAX,
  VOICE_MEMOS_PER_MESSAGE_MAX,
} from "#helpers/voiceMemo";
export { SLACK_THREAD_REPLY_LIMIT } from "#queries/chatArchive";
export {
  HOME_AROUND_APP_CONVERSATIONS_PER_STREAM,
  HOME_AROUND_ENTRIES_PER_CIRCLE,
  HOME_RIVER_AGENT_RUNS_LIMIT,
  HOME_RIVER_ITEMS_LIMIT,
  HOME_RIVER_STATUS_CHANGES_LIMIT,
  HOME_SINCE_AGENT_RUNS_LIMIT,
  HOME_SINCE_STATUS_CHANGES_LIMIT,
  type HomeAroundCircleRow,
  type HomeBriefAgentMessageRow,
  type HomeBriefMessageRow,
  type HomeBriefRow,
  type HomeRiverAgentRunRow,
  type HomeRiverItemRow,
  type HomeRiverStatusChangeRow,
  type HomeSinceAgentRunRow,
  type HomeSinceStatusChangeRow,
  type HomeStateRow,
} from "#queries/home";
export {
  type HomeBriefAgentMessageSource,
  type HomeBriefMessageSource,
  type HomeBriefReplyOutcome,
  type HomeBriefSourceRow,
  homeBriefSourceRowsOf,
} from "#queries/homeBriefSources";
export {
  type HomeSinceAgentRun,
  type HomeSinceStatusChange,
  homeSinceEvents,
} from "#queries/homeSince";
export {
  CIRCLE_EXTERNALS_MAX,
  type CircleExternalsResult,
  MEMBER_PERSONS_MAX,
  type MemberPersonsResult,
  type PairExternalPromisesResult,
  PERSON_MERGE_SUGGESTIONS_MAX,
  PERSON_MET_IN_MAX,
  PERSON_PROMISES_MAX,
  type PersonByIdResult,
  type PersonMergeSuggestionsResult,
  type PersonMetInResult,
  type PersonPromisesResult,
} from "#queries/persons";
export {
  UNLABELED_VOICES_MAX,
  type UnlabeledCallVoicesResult,
  type VoiceMemoForDirectMessageResult,
  type VoiceMemoForMessageResult,
} from "#queries/voice";

export const AGENT_CONVERSATION_EVENTS_PAGE_SIZE = 200;
export const AGENT_CONVERSATION_MESSAGES_LIMIT = 200;
export const AGENT_CONVERSATIONS_PAGE_SIZE = 50;
export const AGENT_SIDEBAR_CONVERSATIONS_PAGE_SIZE = 7;
export const APP_CONVERSATIONS_PAGE_SIZE = 25;
export const CALL_RECAP_CHAT_PAGE_SIZE = 50;
export const CALL_RECAP_TRANSCRIPT_PAGE_SIZE = 100;
export const CIRCLE_FEED_PAGE_SIZE = 25;
export const CIRCLE_FEED_MOBILE_PAGE_SIZE = 15;
export const CIRCLE_MEMBERS_PAGE_SIZE = 50;
export const CIRCLES_DISCOVER_PAGE_SIZE = 30;
export const CONVERSATION_EVENTS_PAGE_SIZE = 50;
export const CUSTOM_EMOJI_PAGE_SIZE = 50;
export const DM_MESSAGES_PAGE_SIZE = 100;
export const MEMBER_COUNT_LIMIT = 100;
export const NOTIFICATIONS_PAGE_SIZE = 100;
export const PEOPLE_EVERYONE_PAGE_SIZE = MEMBER_COUNT_LIMIT;
export const PUBLIC_LINKS_PAGE_SIZE = 50;
export const SLACK_ARCHIVE_PAGE_SIZE = 50;
export const WORKSPACE_INVITES_PAGE_SIZE = 50;
export const WORKSPACE_MEMBERS_PAGE_SIZE = 50;

type ConversationEventPageQuery = typeof queries.events.conversationEvents;
type ConversationEventPageQueryOptions = Parameters<ConversationEventPageQuery>[0];
type ConversationEventPageQueryResult = ReturnType<ConversationEventPageQuery>;

export const getConversationEventPageQuery = ({
  postId,
  teamId,
  dir,
  limit,
  start,
  inclusive,
}: ConversationEventPageQueryOptions): ConversationEventPageQueryResult =>
  queries.events.conversationEvents({
    postId,
    teamId,
    dir,
    limit,
    start,
    ...(inclusive === undefined ? {} : { inclusive }),
  });

type AgentConversationEventPageQuery = typeof queries.ai.conversationEvents;
type AgentConversationEventPageQueryOptions = Parameters<AgentConversationEventPageQuery>[0];
type AgentConversationEventPageQueryResult = ReturnType<AgentConversationEventPageQuery>;

export const getAgentConversationEventPageQuery = ({
  conversationId,
  dir,
  limit,
  start,
}: AgentConversationEventPageQueryOptions): AgentConversationEventPageQueryResult =>
  queries.ai.conversationEvents({ conversationId, dir, limit, start });

export const getInitialAgentConversationEventPageQuery = (options: {
  conversationId: string;
}): AgentConversationEventPageQueryResult =>
  getAgentConversationEventPageQuery({
    ...options,
    dir: "backward",
    limit: AGENT_CONVERSATION_EVENTS_PAGE_SIZE,
    start: null,
  });

export const getInitialAgentConversationMessagesQuery = ({
  conversationId,
}: {
  conversationId: string;
}) =>
  queries.ai.conversationMessages({
    conversationId,
    dir: "backward",
    limit: AGENT_CONVERSATION_MESSAGES_LIMIT,
    start: null,
  });

export const getAgentConversationTasksQuery = ({
  conversationId,
}: Parameters<typeof queries.ai.conversationTasks>[0]) =>
  queries.ai.conversationTasks({ conversationId });

export const getAgentConversationRunningTasksQuery = ({
  conversationId,
}: Parameters<typeof queries.ai.conversationRunningTasks>[0]) =>
  queries.ai.conversationRunningTasks({ conversationId });

type AgentConversationQueryResult = ReturnType<typeof queries.ai.conversation>;

interface AgentConversationOpenQueriesOptions {
  conversationId: string;
  initiatedFromPostId?: string | null;
  copiedFromId?: string | null;
  activity?: boolean;
}

interface AgentConversationOpenQueries {
  conversation: AgentConversationQueryResult;
  rootMessages: ReturnType<typeof getInitialAgentConversationMessagesQuery>;
  firstEventPage: AgentConversationEventPageQueryResult;
  queuedMessages: ReturnType<typeof queries.ai.queuedMessages>;
  panelTabs: ReturnType<typeof queries.panelTabs.forConversation>;
  startedFromPost: ReturnType<typeof queries.posts.recent> | undefined;
  copiedFrom: AgentConversationQueryResult | undefined;
  tasks: ReturnType<typeof getAgentConversationTasksQuery> | undefined;
  runningTasks: ReturnType<typeof getAgentConversationRunningTasksQuery> | undefined;
}

export const getAgentConversationOpenQueries = ({
  conversationId,
  initiatedFromPostId,
  copiedFromId,
  activity,
}: AgentConversationOpenQueriesOptions): AgentConversationOpenQueries => ({
  conversation: queries.ai.conversation({ id: conversationId }),
  rootMessages: getInitialAgentConversationMessagesQuery({ conversationId }),
  firstEventPage: getInitialAgentConversationEventPageQuery({ conversationId }),
  queuedMessages: queries.ai.queuedMessages({ conversationId }),
  panelTabs: queries.panelTabs.forConversation({ conversationId }),
  startedFromPost:
    initiatedFromPostId == null
      ? undefined
      : queries.posts.recent({ postIds: [initiatedFromPostId] }),
  copiedFrom: copiedFromId == null ? undefined : queries.ai.conversation({ id: copiedFromId }),
  tasks: activity === true ? getAgentConversationTasksQuery({ conversationId }) : undefined,
  runningTasks:
    activity === true ? getAgentConversationRunningTasksQuery({ conversationId }) : undefined,
});

export const getAgentChainItemsQuery = ({
  conversationId,
  segmentId,
}: Parameters<typeof queries.ai.chainItems>[0]) =>
  queries.ai.chainItems({ conversationId, segmentId });

export const getAgentTurnTextSegmentsQuery = ({
  conversationId,
  messageId,
}: Parameters<typeof queries.ai.turnTextSegments>[0]) =>
  queries.ai.turnTextSegments({ conversationId, messageId });

export const getAgentChainItemDetailQuery = ({
  conversationId,
  itemId,
}: Parameters<typeof queries.ai.chainItemDetail>[0]) =>
  queries.ai.chainItemDetail({ conversationId, itemId });

type AgentConversationsPageQuery = typeof queries.ai.conversations;
type AgentConversationsPageQueryOptions = Parameters<AgentConversationsPageQuery>[0];
type AgentConversationsPageQueryResult = ReturnType<AgentConversationsPageQuery>;

export type { AgentConversationFilter } from "#helpers/index";
export type { ReferenceContextRow } from "#queries/referenceContexts";
export { AGENT_CONVERSATION_FILTER_COUNT_LIMIT } from "#queries/ai";

export const getAgentConversationsPageQuery = ({
  dir,
  limit,
  start,
  filter,
}: AgentConversationsPageQueryOptions): AgentConversationsPageQueryResult =>
  queries.ai.conversations({ dir, limit, start, filter });

export const getInitialAgentConversationsPageQuery = (): AgentConversationsPageQueryResult =>
  getAgentConversationsPageQuery({
    dir: "backward",
    limit: AGENT_CONVERSATIONS_PAGE_SIZE,
    start: null,
  });

export const getAgentConversationsFilterCountQuery = (filter: AgentConversationFilter) =>
  queries.ai.conversationFilterCount({ filter });

type AgentSidebarConversationsPageQuery = typeof queries.ai.sidebarConversations;
type AgentSidebarConversationsPageQueryOptions = Parameters<AgentSidebarConversationsPageQuery>[0];
type AgentSidebarConversationsPageQueryResult = ReturnType<AgentSidebarConversationsPageQuery>;

export const getAgentSidebarConversationsPageQuery = ({
  dir,
  limit,
  start,
  excludedConversationIds,
}: AgentSidebarConversationsPageQueryOptions): AgentSidebarConversationsPageQueryResult =>
  queries.ai.sidebarConversations({
    dir,
    limit,
    start,
    ...(excludedConversationIds?.length ? { excludedConversationIds } : {}),
  });

export const getInitialAgentSidebarConversationsPageQuery =
  (): AgentSidebarConversationsPageQueryResult =>
    getAgentSidebarConversationsPageQuery({
      dir: "backward",
      limit: AGENT_SIDEBAR_CONVERSATIONS_PAGE_SIZE + AGENT_CONVERSATION_PIN_LIMIT,
      start: null,
    });

export const getCircleFeedPageQuery = ({
  teamId,
  sort,
  dir,
  limit,
  start,
}: Omit<Parameters<typeof queries.events.circleFeed>[0], "afterActivityId">) =>
  queries.events.circleFeed({ teamId, sort, dir, limit, start });

export const getHostedCircleFeedPageQuery = ({
  teamId,
  dir,
  limit,
  start,
}: Parameters<typeof queries.hostedBlocks.circleFeed>[0]) =>
  queries.hostedBlocks.circleFeed({ teamId, dir, limit, start });

export const getAppConversationPageQuery = ({
  teamId,
  appStreamId,
  excludedStreamIds,
  dir,
  limit,
  start,
}: Parameters<typeof queries.appStreams.conversations>[0]) =>
  queries.appStreams.conversations({ teamId, appStreamId, excludedStreamIds, dir, limit, start });

export const getAppStreamLogPageQuery = ({
  teamId,
  streamIds,
  search,
  dir,
  limit,
  start,
  inclusive,
}: Parameters<typeof queries.appStreams.log>[0]) =>
  queries.appStreams.log({
    teamId,
    ...(streamIds === undefined ? {} : { streamIds }),
    ...(search === undefined ? {} : { search }),
    dir,
    limit,
    start,
    ...(inclusive === undefined ? {} : { inclusive }),
  });

export const getInitialAppConversationPageQuery = (
  options: Pick<
    Parameters<typeof queries.appStreams.conversations>[0],
    "teamId" | "appStreamId" | "excludedStreamIds"
  >,
) =>
  getAppConversationPageQuery({
    ...options,
    dir: "backward",
    limit: APP_CONVERSATIONS_PAGE_SIZE,
    start: null,
  });

export const getCallRecapTranscriptPageQuery = ({
  callId,
  teamId,
  transcriptVersion,
  dir,
  limit,
  start,
  inclusive,
}: Parameters<typeof queries.callRecap.transcriptSegments>[0]) =>
  queries.callRecap.transcriptSegments({
    callId,
    teamId,
    transcriptVersion,
    dir,
    limit,
    start,
    ...(inclusive === undefined ? {} : { inclusive }),
  });

export const getCallRecapChatPageQuery = ({
  callId,
  teamId,
  dir,
  limit,
  start,
  inclusive,
}: Parameters<typeof queries.callRecap.chatMessages>[0]) =>
  queries.callRecap.chatMessages({
    callId,
    teamId,
    dir,
    limit,
    start,
    ...(inclusive === undefined ? {} : { inclusive }),
  });

export const getCircleChatStreamPageQuery = ({
  teamId,
  dir,
  limit,
  start,
  inclusive,
}: Parameters<typeof queries.circleChat.stream>[0]) =>
  queries.circleChat.stream({
    teamId,
    dir,
    limit,
    start,
    ...(inclusive === undefined ? {} : { inclusive }),
  });

export const getCircleChatPaneEventsPageQuery = ({
  teamId,
  postId,
  dir,
  limit,
  start,
  inclusive,
}: Parameters<typeof queries.circleChat.paneEvents>[0]) =>
  queries.circleChat.paneEvents({
    teamId,
    postId,
    dir,
    limit,
    start,
    ...(inclusive === undefined ? {} : { inclusive }),
  });

export const getCircleChatConversationsPageQuery = ({
  teamId,
  tab,
  since,
  phases,
  circleStatusIds,
  participant,
  search,
  sort,
  dir,
  limit,
  start,
  inclusive,
}: Parameters<typeof queries.circleChat.conversations>[0]) =>
  queries.circleChat.conversations({
    teamId,
    tab,
    ...(since === undefined ? {} : { since }),
    ...(phases === undefined ? {} : { phases }),
    ...(circleStatusIds === undefined ? {} : { circleStatusIds }),
    ...(participant === undefined ? {} : { participant }),
    ...(search === undefined ? {} : { search }),
    ...(sort === undefined ? {} : { sort }),
    dir,
    limit,
    start,
    ...(inclusive === undefined ? {} : { inclusive }),
  });

export const getCircleChatFilesPageQuery = ({
  teamId,
  type,
  search,
  dir,
  limit,
  start,
  inclusive,
}: Parameters<typeof queries.circleChat.files>[0]) =>
  queries.circleChat.files({
    teamId,
    ...(type === undefined ? {} : { type }),
    ...(search === undefined ? {} : { search }),
    dir,
    limit,
    start,
    ...(inclusive === undefined ? {} : { inclusive }),
  });

export const getCircleChatLinksPageQuery = ({
  teamId,
  search,
  dir,
  limit,
  start,
  inclusive,
}: Parameters<typeof queries.circleChatLinks.links>[0]) =>
  queries.circleChatLinks.links({
    teamId,
    ...(search === undefined ? {} : { search }),
    dir,
    limit,
    start,
    ...(inclusive === undefined ? {} : { inclusive }),
  });

export const getActivityNeedsYouPageQuery = ({
  limit,
  dir,
  start,
  excludeIds,
}: Parameters<typeof queries.activity.needsYou>[0]) =>
  queries.activity.needsYou({ limit, dir, start, ...(excludeIds?.length ? { excludeIds } : {}) });

export const getInitialActivityNeedsYouQuery = () =>
  getActivityNeedsYouPageQuery({ limit: ACTIVITY_PAGE_SIZE, dir: "backward", start: null });

export const getActivityListPageQuery = ({
  limit,
  dir,
  start,
  unread,
}: Parameters<typeof queries.activity.list>[0]) =>
  queries.activity.list({ limit, dir, start, ...(unread ? { unread } : {}) });

export const getInitialActivityListQuery = () =>
  getActivityListPageQuery({ limit: ACTIVITY_PAGE_SIZE, dir: "backward", start: null });

export const getDmMessagesPageQuery = ({
  personId,
  dir,
  limit,
  start,
}: Parameters<typeof queries.people.messagesPaginated>[0]) =>
  queries.people.messagesPaginated({ personId, dir, limit, start });

export const getInitialConversationEventPageQuery = (options: {
  postId: string;
  teamId: string;
}): ConversationEventPageQueryResult =>
  getConversationEventPageQuery({
    ...options,
    dir: "forward",
    limit: CONVERSATION_EVENTS_PAGE_SIZE,
    start: null,
  });

interface InitialCircleFeedQueryOptions {
  limit: number;
  teamId: string;
}

export const getInitialCircleFeedQuery = (options: InitialCircleFeedQueryOptions) =>
  getCircleFeedPageQuery({
    ...options,
    sort: "activity",
    dir: "backward",
    start: null,
  });

export const getInitialDmMessagesQuery = (options: { personId: string }) =>
  getDmMessagesPageQuery({
    ...options,
    dir: "backward",
    limit: DM_MESSAGES_PAGE_SIZE,
    start: null,
  });

export const getPeopleEveryonePageQuery = ({
  search,
  dir,
  limit,
  start,
}: Parameters<typeof queries.people.everyonePage>[0]) =>
  queries.people.everyonePage({ search, dir, limit, start });

export const getInitialPeopleEveryoneQuery = (search?: string) =>
  getPeopleEveryonePageQuery({
    search,
    dir: "forward",
    limit: PEOPLE_EVERYONE_PAGE_SIZE,
    start: null,
  });

interface NotificationsPageQueryOptions {
  isArchived: boolean;
  isRead: boolean;
  dir: PaginationDir;
  limit: number;
  start: TimeStartRow | null;
}

export const getNotificationsPageQuery = ({
  isArchived,
  isRead,
  dir,
  limit,
  start,
}: NotificationsPageQueryOptions) =>
  queries.notifications.paginated({ isArchived, isRead, dir, limit, start });

export const getInitialNotificationsPageQuery = () =>
  getNotificationsPageQuery({
    isArchived: false,
    isRead: true,
    dir: "backward",
    limit: NOTIFICATIONS_PAGE_SIZE,
    start: null,
  });

export const getChatArchivePageQuery = ({
  circleSlug,
  provider,
  sourceChannelIds,
  dir,
  limit,
  start,
}: Parameters<typeof queries.chatArchive.feed>[0]) =>
  queries.chatArchive.feed({ circleSlug, provider, sourceChannelIds, dir, limit, start });

export const getMyPublicLinksPageQuery = ({
  dir,
  limit,
  start,
}: Parameters<typeof queries.publicLinks.myLinks>[0]) =>
  queries.publicLinks.myLinks({ dir, limit, start });

export const getWorkspacePublicLinksPageQuery = ({
  dir,
  limit,
  start,
}: Parameters<typeof queries.publicLinks.workspaceLinks>[0]) =>
  queries.publicLinks.workspaceLinks({ dir, limit, start });

export const getMyPublicRecapsPageQuery = ({
  dir,
  limit,
  start,
}: Parameters<typeof queries.publicLinks.myRecaps>[0]) =>
  queries.publicLinks.myRecaps({ dir, limit, start });

export const getWorkspaceMembersPageQuery = ({
  search,
  role,
  excludeSelf,
  dir,
  limit,
  start,
}: Parameters<typeof queries.orgs.memberPage>[0]) =>
  queries.orgs.memberPage({ search, role, excludeSelf, dir, limit, start });

export const getWorkspaceMembersCountQuery = (
  role?: Parameters<typeof queries.orgs.memberPage>[0]["role"],
) =>
  getWorkspaceMembersPageQuery({ role, dir: "backward", limit: MEMBER_COUNT_LIMIT, start: null });

export const getWorkspaceInvitesPageQuery = ({
  search,
  dir,
  limit,
  start,
}: Parameters<typeof queries.orgs.invitationPage>[0]) =>
  queries.orgs.invitationPage({ search, dir, limit, start });

export const getCircleMembersPageQuery = ({
  circleSlug,
  search,
  role,
  excludeSelf,
  dir,
  limit,
  start,
}: Parameters<typeof queries.circles.memberPage>[0]) =>
  queries.circles.memberPage({ circleSlug, search, role, excludeSelf, dir, limit, start });

export const getCircleMembersCountQuery = ({
  circleSlug,
  role,
}: Pick<Parameters<typeof queries.circles.memberPage>[0], "circleSlug" | "role">) =>
  getCircleMembersPageQuery({
    circleSlug,
    role,
    dir: "backward",
    limit: MEMBER_COUNT_LIMIT,
    start: null,
  });

export const getCirclesDiscoverPageQuery = ({
  search,
  since,
  excludeTeamIds,
  dir,
  limit,
  start,
}: Parameters<typeof queries.circles.discoverPage>[0]) =>
  queries.circles.discoverPage({ search, since, excludeTeamIds, dir, limit, start });

export const getConnectRosterPageQuery = ({
  teamId,
  peerId,
  search,
  dir,
  limit,
  start,
}: Parameters<typeof queries.connect.rosterPage>[0]) =>
  queries.connect.rosterPage({ teamId, peerId, search, dir, limit, start });

export const getCustomEmojiPageQuery = ({
  teamId,
  search,
  dir,
  limit,
  start,
}: Parameters<typeof queries.customEmoji.page>[0]) =>
  queries.customEmoji.page({ teamId, search, dir, limit, start });

export const getWorkspaceNotesPageQuery = ({
  dir,
  limit,
  start,
}: Parameters<typeof queries.circleAgentNotepad.workspaceNotesPage>[0]) =>
  queries.circleAgentNotepad.workspaceNotesPage({ dir, limit, start });
