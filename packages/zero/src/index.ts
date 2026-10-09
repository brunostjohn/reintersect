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
  AgentConversationFilter,
  CallDebriefResult,
  CallDebriefSourcesResult,
  CallRecapChatMessageRow,
  CallRecapSegmentRow,
  ReferenceContextRow,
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
  AGENT_CONVERSATION_EVENTS_PAGE_SIZE,
  AGENT_CONVERSATION_FILTER_COUNT_LIMIT,
  AGENT_CONVERSATION_MESSAGES_LIMIT,
  AGENT_CONVERSATIONS_PAGE_SIZE,
  AGENT_SIDEBAR_CONVERSATIONS_PAGE_SIZE,
  APP_CONVERSATIONS_PAGE_SIZE,
  CALL_DEBRIEF_SOURCES_MAX,
  CALL_RECAP_CHAT_PAGE_SIZE,
  CALL_RECAP_CITED_SEGMENTS_MAX,
  CALL_RECAP_TRANSCRIPT_PAGE_SIZE,
  CIRCLE_FEED_MOBILE_PAGE_SIZE,
  CIRCLE_FEED_PAGE_SIZE,
  CONNECT_ROSTER_LIMIT_MAX,
  CONVERSATION_EVENTS_PAGE_SIZE,
  DM_MESSAGES_PAGE_SIZE,
  EXCLUDED_APP_STREAMS_MAX,
  getAgentChainItemDetailQuery,
  getAgentChainItemsQuery,
  getAgentConversationEventPageQuery,
  getAgentConversationOpenQueries,
  getAgentConversationsFilterCountQuery,
  getAgentConversationsPageQuery,
  getAgentSidebarConversationsPageQuery,
  getAgentTurnTextSegmentsQuery,
  getAppConversationPageQuery,
  getCallRecapChatPageQuery,
  getCallRecapTranscriptPageQuery,
  getChatArchivePageQuery,
  getCircleFeedPageQuery,
  getConversationEventPageQuery,
  getDmMessagesPageQuery,
  getInitialAgentConversationEventPageQuery,
  getInitialAgentConversationMessagesQuery,
  getInitialAgentConversationsPageQuery,
  getInitialAgentSidebarConversationsPageQuery,
  getInitialAppConversationPageQuery,
  getInitialCircleFeedQuery,
  getInitialConversationEventPageQuery,
  getInitialDmMessagesQuery,
  getInitialNotificationsPageQuery,
  getMyPublicLinksPageQuery,
  getMyPublicRecapsPageQuery,
  getNotificationsPageQuery,
  getWorkspacePublicLinksPageQuery,
  NOTIFICATIONS_PAGE_SIZE,
  PUBLIC_LINKS_PAGE_SIZE,
  queries,
  SLACK_ARCHIVE_PAGE_SIZE,
  SLACK_THREAD_REPLY_LIMIT,
} from "#queries/index";
