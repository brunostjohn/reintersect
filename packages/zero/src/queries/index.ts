import { defineQueries } from "@reintersect/database/zero";
import { aiQueries } from "#queries/ai";
import { circleQueries } from "#queries/circles";
import { developerQueries } from "#queries/developer";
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
  developer: developerQueries,
});

export const POST_REPLIES_INITIAL_PAGE_SIZE = 20;

type PostReplyPageQuery = typeof queries.replies.replies;
type PostReplyPageQueryOptions = Parameters<PostReplyPageQuery>[0];
type PostReplyPageQueryResult = ReturnType<PostReplyPageQuery>;

export const getPostReplyPageQuery = (
  options: PostReplyPageQueryOptions,
): PostReplyPageQueryResult => queries.replies.replies(options);

export const getInitialPostReplyPageQuery = (postId: string): PostReplyPageQueryResult =>
  getPostReplyPageQuery({
    postId,
    dir: "forward",
    limit: POST_REPLIES_INITIAL_PAGE_SIZE,
    start: null,
  });
