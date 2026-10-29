import type { TTL } from "@reintersect/database/zero";
import {
  CIRCLE_CHAT_PANE_PAGE_SIZE,
  getCircleChatPaneEventsPageQuery,
  queries,
} from "@reintersect/zero";
import { usePrefetch } from "@reintersect/zero-svelte";
import { useZeroQuery } from "$lib/components/zero";
import { permalinkIslandLimit } from "./permalinkIsland";

interface CirclePaneTarget {
  readonly teamId: string;
  readonly postId: string;
  readonly replyId?: string;
}

interface CirclePanePrefetchOptions {
  readonly target: CirclePaneTarget | undefined;
  readonly ttl?: TTL;
}

export const useCirclePanePrefetch = (getOptions: () => CirclePanePrefetchOptions) => {
  const options = $derived(getOptions());
  const ttl = $derived(options.ttl);
  const target = $derived(options.target);
  const replyId = $derived(target?.replyId);
  const landing = useZeroQuery(
    () =>
      target === undefined || replyId === undefined
        ? undefined
        : queries.circleChat.paneEvent({
            teamId: target.teamId,
            postId: target.postId,
            rowKey: replyId,
          }),
    () => ({ ttl }),
  );
  const start = $derived(
    replyId === undefined || landing.stale || landing.current === undefined
      ? undefined
      : { id: landing.current.id, sortPath: landing.current.sortPath },
  );

  usePrefetch(() => ({
    queries:
      target === undefined
        ? undefined
        : queries.circleChat.card({ teamId: target.teamId, postId: target.postId }),
    ttl,
  }));
  usePrefetch(() => ({
    queries: target === undefined ? undefined : queries.posts.thisPost({ postId: target.postId }),
    ttl,
  }));
  usePrefetch(() => ({
    queries:
      target === undefined
        ? undefined
        : queries.ai.conversationsForPost({ postId: target.postId, teamId: target.teamId }),
    ttl,
  }));
  usePrefetch(() => ({
    queries:
      target === undefined ? undefined : queries.stories.forConversation({ postId: target.postId }),
    ttl,
  }));
  usePrefetch(() => ({
    queries:
      target === undefined || replyId !== undefined
        ? undefined
        : getCircleChatPaneEventsPageQuery({
            teamId: target.teamId,
            postId: target.postId,
            dir: "backward",
            limit: CIRCLE_CHAT_PANE_PAGE_SIZE,
            start: null,
          }),
    ttl,
  }));
  usePrefetch(() => ({
    queries:
      target === undefined || start === undefined
        ? undefined
        : getCircleChatPaneEventsPageQuery({
            teamId: target.teamId,
            postId: target.postId,
            dir: "backward",
            limit: permalinkIslandLimit(CIRCLE_CHAT_PANE_PAGE_SIZE),
            start,
          }),
    ttl,
  }));
  usePrefetch(() => ({
    queries:
      target === undefined || start === undefined
        ? undefined
        : getCircleChatPaneEventsPageQuery({
            teamId: target.teamId,
            postId: target.postId,
            dir: "forward",
            limit: permalinkIslandLimit(CIRCLE_CHAT_PANE_PAGE_SIZE),
            start,
          }),
    ttl,
  }));
};
