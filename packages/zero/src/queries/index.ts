import type { AgentConversationFilter, PaginationDir, TimeStartRow } from "#helpers/index";
import { type DefaultSchema, defineQueries, type QueryRegistry } from "@reintersect/database/zero";
import { agentEnvironmentVariableQueries } from "#queries/agentEnvironmentVariables";
import { aiQueries } from "#queries/ai";
import { appStreamQueries } from "#queries/appStreams";
import { callDebriefQueries } from "#queries/callDebrief";
import { callRecapQueries } from "#queries/callRecap";
import { callQueries } from "#queries/calls";
import { chatArchiveQueries } from "#queries/chatArchive";
import { chatImportQueries } from "#queries/chatImports";
import { circleQueries } from "#queries/circles";
import { citationQueries } from "#queries/citations";
import { connectQueries } from "#queries/connect";
import { connectorResourceQueries } from "#queries/connectorResources";
import { conversationNudgeQueries } from "#queries/conversationNudges";
import { customEmojiQueries } from "#queries/customEmoji";
import { decisionQueries } from "#queries/decisions";
import { developerQueries } from "#queries/developer";
import { eventQueries } from "#queries/events";
import { favouriteQueries } from "#queries/favourites";
import { fileQueries } from "#queries/files";
import { integrationQueries } from "#queries/integrations";
import { memoryQueries } from "#queries/memories";
import { mySearches, mySearchHistory } from "#queries/mySearches";
import { notificationQueries } from "#queries/notifications";
import { orgQueries } from "#queries/orgs";
import { panelTabQueries } from "#queries/panelTabs";
import { personQueries } from "#queries/people";
import { pollQueries } from "#queries/polls";
import { postDraftQueries } from "#queries/postDrafts";
import { postQueries } from "#queries/posts";
import { publicLinkQueries } from "#queries/publicLinks";
import { referenceContextQueries } from "#queries/referenceContexts";
import { repliesQueries } from "#queries/replies";
import { reviewCommentQueries } from "#queries/reviewComments";
import { teamBookmarkQueries } from "#queries/teamBookmarks";
import { videoAssetQueries, videoMomentReactionQueries } from "#queries/videos";

export { EXCLUDED_APP_STREAMS_MAX } from "#queries/appStreams";
export {
  CALL_DEBRIEF_SOURCES_MAX,
  type CallDebriefResult,
  type CallDebriefSourcesResult,
} from "#queries/callDebrief";
export {
  CALL_RECAP_CITED_SEGMENTS_MAX,
  type CallRecapChatMessageRow,
  type CallRecapSegmentRow,
} from "#queries/callRecap";
export { CONNECT_ROSTER_LIMIT_MAX } from "#queries/connect";

type QueryDefinitionTree = {
  agentEnvironmentVariables: typeof agentEnvironmentVariableQueries;
  ai: typeof aiQueries;
  calls: typeof callQueries & typeof callDebriefQueries;
  callRecap: typeof callRecapQueries;
  appStreams: typeof appStreamQueries;
  citations: typeof citationQueries;
  circles: typeof circleQueries;
  connect: typeof connectQueries;
  connectorResources: typeof connectorResourceQueries;
  conversationNudges: typeof conversationNudgeQueries;
  customEmoji: typeof customEmojiQueries;
  decisions: typeof decisionQueries;
  orgs: typeof orgQueries;
  panelTabs: typeof panelTabQueries;
  people: typeof personQueries;
  postDrafts: typeof postDraftQueries;
  reviewComments: typeof reviewCommentQueries;
  posts: typeof postQueries;
  publicLinks: typeof publicLinkQueries;
  polls: typeof pollQueries;
  referenceContexts: typeof referenceContextQueries;
  searches: typeof mySearches;
  searchHistory: typeof mySearchHistory;
  notifications: typeof notificationQueries;
  replies: typeof repliesQueries;
  teamBookmarks: typeof teamBookmarkQueries;
  events: typeof eventQueries;
  favourites: typeof favouriteQueries;
  files: typeof fileQueries;
  developer: typeof developerQueries;
  integrations: typeof integrationQueries;
  memories: typeof memoryQueries;
  videoAssets: typeof videoAssetQueries;
  videoMomentReactions: typeof videoMomentReactionQueries;
  chatArchive: typeof chatArchiveQueries;
  chatImports: typeof chatImportQueries;
};

export const queries: QueryRegistry<QueryDefinitionTree, DefaultSchema> = defineQueries({
  agentEnvironmentVariables: agentEnvironmentVariableQueries,
  ai: aiQueries,
  calls: { ...callQueries, ...callDebriefQueries },
  callRecap: callRecapQueries,
  appStreams: appStreamQueries,
  citations: citationQueries,
  circles: circleQueries,
  connect: connectQueries,
  connectorResources: connectorResourceQueries,
  conversationNudges: conversationNudgeQueries,
  customEmoji: customEmojiQueries,
  decisions: decisionQueries,
  orgs: orgQueries,
  panelTabs: panelTabQueries,
  people: personQueries,
  postDrafts: postDraftQueries,
  reviewComments: reviewCommentQueries,
  posts: postQueries,
  publicLinks: publicLinkQueries,
  polls: pollQueries,
  referenceContexts: referenceContextQueries,
  searches: mySearches,
  searchHistory: mySearchHistory,
  notifications: notificationQueries,
  replies: repliesQueries,
  teamBookmarks: teamBookmarkQueries,
  events: eventQueries,
  favourites: favouriteQueries,
  files: fileQueries,
  developer: developerQueries,
  integrations: integrationQueries,
  memories: memoryQueries,
  videoAssets: videoAssetQueries,
  videoMomentReactions: videoMomentReactionQueries,
  chatArchive: chatArchiveQueries,
  chatImports: chatImportQueries,
});

export { SLACK_THREAD_REPLY_LIMIT } from "#queries/chatArchive";

export const AGENT_CONVERSATION_EVENTS_PAGE_SIZE = 200;
export const AGENT_CONVERSATION_MESSAGES_LIMIT = 200;
export const AGENT_CONVERSATIONS_PAGE_SIZE = 50;
export const AGENT_SIDEBAR_CONVERSATIONS_PAGE_SIZE = 11;
export const APP_CONVERSATIONS_PAGE_SIZE = 25;
export const CALL_RECAP_CHAT_PAGE_SIZE = 50;
export const CALL_RECAP_TRANSCRIPT_PAGE_SIZE = 100;
export const CIRCLE_FEED_PAGE_SIZE = 25;
export const CIRCLE_FEED_MOBILE_PAGE_SIZE = 15;
export const CONVERSATION_EVENTS_PAGE_SIZE = 50;
export const DM_MESSAGES_PAGE_SIZE = 100;
export const NOTIFICATIONS_PAGE_SIZE = 100;
export const PUBLIC_LINKS_PAGE_SIZE = 50;
export const SLACK_ARCHIVE_PAGE_SIZE = 50;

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

export const AGENT_CONVERSATION_FILTER_COUNT_LIMIT = 100;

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

export const getAgentConversationsFilterCountQuery = (
  filter: AgentConversationFilter,
): AgentConversationsPageQueryResult =>
  getAgentConversationsPageQuery({
    dir: "backward",
    limit: AGENT_CONVERSATION_FILTER_COUNT_LIMIT,
    start: null,
    filter,
  });

type AgentSidebarConversationsPageQuery = typeof queries.ai.sidebarConversations;
type AgentSidebarConversationsPageQueryOptions = Parameters<AgentSidebarConversationsPageQuery>[0];
type AgentSidebarConversationsPageQueryResult = ReturnType<AgentSidebarConversationsPageQuery>;

export const getAgentSidebarConversationsPageQuery = ({
  dir,
  limit,
  start,
}: AgentSidebarConversationsPageQueryOptions): AgentSidebarConversationsPageQueryResult =>
  queries.ai.sidebarConversations({ dir, limit, start });

export const getInitialAgentSidebarConversationsPageQuery =
  (): AgentSidebarConversationsPageQueryResult =>
    getAgentSidebarConversationsPageQuery({
      dir: "backward",
      limit: AGENT_SIDEBAR_CONVERSATIONS_PAGE_SIZE,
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

export const getAppConversationPageQuery = ({
  teamId,
  appStreamId,
  excludedStreamIds,
  dir,
  limit,
  start,
}: Parameters<typeof queries.appStreams.conversations>[0]) =>
  queries.appStreams.conversations({ teamId, appStreamId, excludedStreamIds, dir, limit, start });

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
