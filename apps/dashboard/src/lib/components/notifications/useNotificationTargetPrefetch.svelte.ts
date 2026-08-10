import {
  CONVERSATION_EVENTS_PAGE_SIZE,
  getConversationEventPageQuery,
  getInitialConversationEventCursorQuery,
  getInitialConversationEventPageQuery,
  queries,
} from "@reintersect/zero";
import { usePrefetch } from "@reintersect/zero-svelte";
import { useZeroQuery } from "$lib/components/zero";
import { DASHBOARD_URL } from "$lib/constants";
import { resolveNotificationPrefetchTarget } from "./notificationTarget";

const prefetchedUrls = new Set<string>();

export const useNotificationTargetPrefetch = (getRedirectUrl: () => string | null | undefined) => {
  const armedUrl = $derived.by(() => {
    const url = getRedirectUrl();
    if (!url || prefetchedUrls.has(url)) return undefined;
    return url;
  });
  const target = $derived(resolveNotificationPrefetchTarget(armedUrl, DASHBOARD_URL));

  $effect(() => {
    if (armedUrl === undefined || target === undefined) return;
    prefetchedUrls.add(armedUrl);
  });

  const _postPrefetch = usePrefetch(() => ({
    queries: target ? queries.posts.thisPost({ postId: target.postId }) : undefined,
    ttl: "1m",
  }));

  const targetPostQuery = useZeroQuery(() =>
    target ? queries.posts.thisPost({ postId: target.postId }) : undefined,
  );
  const eventArgs = $derived.by(() => {
    const teamId = targetPostQuery.current?.teamId;
    if (target === undefined || teamId === undefined) return undefined;
    return { postId: target.postId, teamId };
  });

  const _eventsPrefetch = usePrefetch(() => ({
    queries: eventArgs ? getInitialConversationEventPageQuery(eventArgs) : undefined,
    ttl: "1m",
  }));

  const _eventCursorsPrefetch = usePrefetch(() => ({
    queries: eventArgs ? getInitialConversationEventCursorQuery(eventArgs) : undefined,
    ttl: "1m",
  }));

  const singleArgs = $derived.by(() => {
    const teamId = targetPostQuery.current?.teamId;
    if (target?.replyId === undefined || teamId === undefined) return undefined;
    return { postId: target.postId, teamId, replyId: target.replyId };
  });

  const _permalinkSinglePrefetch = usePrefetch(() => ({
    queries: singleArgs ? queries.events.conversationEventByReplyId(singleArgs) : undefined,
    ttl: "1m",
  }));

  const permalinkRowQuery = useZeroQuery(() =>
    singleArgs ? queries.events.conversationEventByReplyId(singleArgs) : undefined,
  );
  const permalinkWindow = $derived.by(() => {
    const row = permalinkRowQuery.current;
    if (eventArgs === undefined || row == null) return undefined;
    return { ...eventArgs, start: { id: row.id, sortPath: row.sortPath } };
  });

  const _permalinkBackwardPrefetch = usePrefetch(() => ({
    queries: permalinkWindow
      ? getConversationEventPageQuery({
          ...permalinkWindow,
          dir: "backward",
          limit: CONVERSATION_EVENTS_PAGE_SIZE / 2 + 1,
        })
      : undefined,
    ttl: "1m",
  }));

  const _permalinkForwardPrefetch = usePrefetch(() => ({
    queries: permalinkWindow
      ? getConversationEventPageQuery({
          ...permalinkWindow,
          dir: "forward",
          limit: CONVERSATION_EVENTS_PAGE_SIZE / 2,
        })
      : undefined,
    ttl: "1m",
  }));
};
