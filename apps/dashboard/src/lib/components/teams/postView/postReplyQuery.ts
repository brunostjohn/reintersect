import { queries } from "@reintersect/zero";

export const POST_REPLIES_INITIAL_PAGE_SIZE = 20;

type PostReplyPageQueryOptions = Parameters<typeof queries.replies.replies>[0];

export const getPostReplyPageQuery = (options: PostReplyPageQueryOptions) =>
  queries.replies.replies(options);

export const getInitialPostReplyPageQuery = (postId: string) =>
  getPostReplyPageQuery({
    postId,
    dir: "forward",
    limit: POST_REPLIES_INITIAL_PAGE_SIZE,
    start: null,
  });
