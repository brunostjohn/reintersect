import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import { getContext, setContext } from "svelte";

type PostViewPost = NonNullable<QueryResultType<typeof queries.posts.thisPost>>;

interface PostViewPostContext {
  readonly current: PostViewPost;
}

const POST_VIEW_POST_CONTEXT_KEY = Symbol("postViewPost");

export const setPostViewPostContext = (post: () => PostViewPost) =>
  setContext<PostViewPostContext>(POST_VIEW_POST_CONTEXT_KEY, {
    get current() {
      return post();
    },
  });

export const usePostViewPostContext = () =>
  getContext<PostViewPostContext | undefined>(POST_VIEW_POST_CONTEXT_KEY);
