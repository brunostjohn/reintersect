import type { PaginationDir, TimeStartRow } from "#helpers/index";
import { defineQueries } from "@reintersect/database/zero";
import { aiQueries } from "#queries/ai";
import { circleQueries } from "#queries/circles";
import { citationQueries } from "#queries/citations";
import { developerQueries } from "#queries/developer";
import { eventQueries } from "#queries/events";
import { mySearches } from "#queries/mySearches";
import { notificationQueries } from "#queries/notifications";
import { orgQueries } from "#queries/orgs";
import { personQueries } from "#queries/people";
import { postDraftQueries } from "#queries/postDrafts";
import { postQueries } from "#queries/posts";
import { repliesQueries } from "#queries/replies";

export const queries = defineQueries({
  ai: aiQueries,
  citations: citationQueries,
  circles: circleQueries,
  orgs: orgQueries,
  people: personQueries,
  postDrafts: postDraftQueries,
  posts: postQueries,
  searches: mySearches,
  notifications: notificationQueries,
  replies: repliesQueries,
  events: eventQueries,
  developer: developerQueries,
});

export const CIRCLE_FEED_PAGE_SIZE = 50;
export const CONVERSATION_EVENTS_PAGE_SIZE = 50;
export const DM_MESSAGES_PAGE_SIZE = 100;
export const NOTIFICATIONS_PAGE_SIZE = 100;

type ConversationEventPageQuery = typeof queries.events.conversationEvents;
type ConversationEventPageQueryOptions = Parameters<ConversationEventPageQuery>[0];
type ConversationEventPageQueryResult = ReturnType<ConversationEventPageQuery>;

export const getConversationEventPageQuery = ({
  postId,
  teamId,
  dir,
  limit,
  start,
}: ConversationEventPageQueryOptions): ConversationEventPageQueryResult =>
  queries.events.conversationEvents({ postId, teamId, dir, limit, start });

export const getCircleFeedPageQuery = ({
  teamId,
  dir,
  limit,
  start,
}: Parameters<typeof queries.events.circleFeed>[0]) =>
  queries.events.circleFeed({ teamId, dir, limit, start });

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

export const getInitialCircleFeedQuery = (options: { teamId: string }) =>
  getCircleFeedPageQuery({
    ...options,
    dir: "backward",
    limit: CIRCLE_FEED_PAGE_SIZE,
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
