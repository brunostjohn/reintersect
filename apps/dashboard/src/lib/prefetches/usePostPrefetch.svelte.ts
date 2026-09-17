import type { TTL } from "@reintersect/database/zero";
import {
  CONVERSATION_EVENTS_PAGE_SIZE,
  getConversationEventPageQuery,
  getInitialConversationEventPageQuery,
  queries,
} from "@reintersect/zero";
import { usePrefetch } from "@reintersect/zero-svelte";
import { useZeroQuery } from "$lib/components/zero";
import { INTENT_PREFETCH_TTL, usePrefetchIntent } from "./usePrefetchIntent.svelte";

interface PostPrefetchOptions {
  active: boolean;
  postId: string | undefined;
  teamId?: string;
  replyId?: string;
  includeAgentRuns?: boolean;
  ttl: TTL;
}

export const usePostPrefetch = (getOptions: () => PostPrefetchOptions) => {
  const options = $derived(getOptions());
  const postId = $derived(options.active ? options.postId : undefined);
  const _postPrefetch = usePrefetch(() => ({
    queries: postId === undefined ? undefined : queries.posts.thisPost({ postId }),
    ttl: options.ttl,
  }));
  const _watermarkPrefetch = usePrefetch(() => ({
    queries: postId === undefined ? undefined : queries.posts.isSubscribed({ postId }),
    ttl: options.ttl,
  }));
  const postQuery = useZeroQuery(
    () =>
      postId !== undefined && options.teamId === undefined
        ? queries.posts.thisPost({ postId })
        : undefined,
    () => ({ ttl: options.ttl }),
  );
  const eventTarget = $derived.by(() => {
    if (postId === undefined) return undefined;
    const teamId = options.teamId ?? (postQuery.stale ? undefined : postQuery.current?.teamId);
    if (teamId === undefined) return undefined;

    return { postId, teamId };
  });
  const _eventsPrefetch = usePrefetch(() => ({
    queries: eventTarget ? getInitialConversationEventPageQuery(eventTarget) : undefined,
    ttl: options.ttl,
  }));

  const singleQuery = () =>
    eventTarget && options.replyId !== undefined
      ? queries.events.conversationEventByReplyId({
          postId: eventTarget.postId,
          teamId: eventTarget.teamId,
          replyId: options.replyId,
        })
      : undefined;
  const _singlePrefetch = usePrefetch(() => ({ queries: singleQuery(), ttl: options.ttl }));
  const rowQuery = useZeroQuery(singleQuery, () => ({ ttl: options.ttl }));
  const window = $derived.by(() => {
    const row = rowQuery.current;
    if (eventTarget === undefined || options.replyId === undefined || rowQuery.stale || row == null)
      return undefined;

    return { ...eventTarget, start: { id: row.id, sortPath: row.sortPath } };
  });

  const _backwardPrefetch = usePrefetch(() => ({
    queries: window
      ? getConversationEventPageQuery({
          ...window,
          dir: "backward",
          limit: Math.floor(CONVERSATION_EVENTS_PAGE_SIZE / 2),
        })
      : undefined,
    ttl: options.ttl,
  }));
  const _forwardPrefetch = usePrefetch(() => ({
    queries: window
      ? getConversationEventPageQuery({
          ...window,
          dir: "forward",
          limit: Math.floor(CONVERSATION_EVENTS_PAGE_SIZE / 2),
        })
      : undefined,
    ttl: options.ttl,
  }));
  const _agentRunsPrefetch = usePrefetch(() => ({
    queries:
      eventTarget && options.includeAgentRuns === true
        ? queries.ai.conversationsForPost(eventTarget)
        : undefined,
    ttl: options.ttl,
  }));
};

interface PostPrefetchIntentOptions extends Omit<PostPrefetchOptions, "active" | "ttl"> {
  enabled?: boolean;
  ttl?: TTL;
}

export const usePostPrefetchIntent = (getOptions: () => PostPrefetchIntentOptions) => {
  const intent = usePrefetchIntent();
  const active = $derived(intent.active);
  usePostPrefetch(() => {
    const options = getOptions();
    return {
      ...options,
      active: active && options.enabled !== false,
      ttl: options.ttl ?? INTENT_PREFETCH_TTL,
    };
  });

  return { intent: intent.attach };
};
