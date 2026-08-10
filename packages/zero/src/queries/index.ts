import { defineQueries } from "@reintersect/database/zero";
import { aiQueries } from "#queries/ai";
import { circleQueries } from "#queries/circles";
import { developerQueries } from "#queries/developer";
import { eventQueries } from "#queries/events";
import { mySearches } from "#queries/mySearches";
import { notificationQueries } from "#queries/notifications";
import { orgQueries } from "#queries/orgs";
import { personQueries } from "#queries/people";
import { postQueries } from "#queries/posts";
import { repliesQueries } from "#queries/replies";

export const queries = defineQueries({
  ai: aiQueries,
  circles: circleQueries,
  orgs: orgQueries,
  people: personQueries,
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

const PAGE_PROBE = 1;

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

export const getConversationEventCursorPageQuery = ({
  postId,
  teamId,
  dir,
  limit,
  start,
}: Parameters<typeof queries.events.conversationEventCursors>[0]) =>
  queries.events.conversationEventCursors({ postId, teamId, dir, limit, start });

export const getCircleFeedPageQuery = ({
  teamId,
  dir,
  limit,
  start,
}: Parameters<typeof queries.events.circleFeed>[0]) =>
  queries.events.circleFeed({ teamId, dir, limit, start });

export const getCircleFeedCursorPageQuery = ({
  teamId,
  dir,
  limit,
  start,
}: Parameters<typeof queries.events.circleFeedCursors>[0]) =>
  queries.events.circleFeedCursors({ teamId, dir, limit, start });

export const getDmMessagesPageQuery = ({
  personId,
  dir,
  limit,
  start,
}: Parameters<typeof queries.people.messagesPaginated>[0]) =>
  queries.people.messagesPaginated({ personId, dir, limit, start });

export const getDmMessageCursorsPageQuery = ({
  personId,
  dir,
  limit,
  start,
}: Parameters<typeof queries.people.messageCursorsPaginated>[0]) =>
  queries.people.messageCursorsPaginated({ personId, dir, limit, start });

export const getInitialConversationEventPageQuery = (options: {
  postId: string;
  teamId: string;
}): ConversationEventPageQueryResult =>
  getConversationEventPageQuery({
    ...options,
    dir: "forward",
    limit: CONVERSATION_EVENTS_PAGE_SIZE + PAGE_PROBE,
    start: null,
  });

export const getInitialConversationEventCursorQuery = (options: {
  postId: string;
  teamId: string;
}) =>
  getConversationEventCursorPageQuery({
    ...options,
    dir: "forward",
    limit: CONVERSATION_EVENTS_PAGE_SIZE + PAGE_PROBE,
    start: null,
  });

export const getInitialCircleFeedQuery = (options: { teamId: string }) =>
  getCircleFeedPageQuery({
    ...options,
    dir: "backward",
    limit: CIRCLE_FEED_PAGE_SIZE + PAGE_PROBE,
    start: null,
  });

export const getInitialCircleFeedCursorQuery = (options: { teamId: string }) =>
  getCircleFeedCursorPageQuery({
    ...options,
    dir: "backward",
    limit: CIRCLE_FEED_PAGE_SIZE + PAGE_PROBE,
    start: null,
  });

export const getInitialDmMessagesQuery = (options: { personId: string }) =>
  getDmMessagesPageQuery({
    ...options,
    dir: "backward",
    limit: DM_MESSAGES_PAGE_SIZE + PAGE_PROBE,
    start: null,
  });

export const getInitialDmMessageCursorsQuery = (options: { personId: string }) =>
  getDmMessageCursorsPageQuery({
    ...options,
    dir: "backward",
    limit: DM_MESSAGES_PAGE_SIZE + PAGE_PROBE,
    start: null,
  });
