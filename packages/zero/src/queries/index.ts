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

export const CONVERSATION_EVENTS_INITIAL_PAGE_SIZE = 20;

type ConversationEventPageQuery = typeof queries.events.conversationEvents;
type ConversationEventPageQueryOptions = Parameters<ConversationEventPageQuery>[0];
type ConversationEventPageQueryResult = ReturnType<ConversationEventPageQuery>;

export const getConversationEventPageQuery = (
  options: ConversationEventPageQueryOptions,
): ConversationEventPageQueryResult => queries.events.conversationEvents(options);

export const getInitialConversationEventPageQuery = (
  postId: string,
): ConversationEventPageQueryResult =>
  getConversationEventPageQuery({
    postId,
    dir: "forward",
    limit: CONVERSATION_EVENTS_INITIAL_PAGE_SIZE,
    start: null,
  });
