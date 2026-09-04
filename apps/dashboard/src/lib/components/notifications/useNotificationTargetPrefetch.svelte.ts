import {
  CONVERSATION_EVENTS_PAGE_SIZE,
  getConversationEventPageQuery,
  getInitialAgentConversationEventPageQuery,
  getInitialConversationEventPageQuery,
  getInitialDmMessagesQuery,
  queries,
} from "@reintersect/zero";
import { usePrefetch } from "@reintersect/zero-svelte";
import { useZeroQuery } from "$lib/components/zero";
import { DASHBOARD_URL } from "$lib/constants";
import { useCircleFeedPrefetch } from "$lib/prefetches/useCircleFeedPrefetch.svelte";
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

  const postTarget = $derived(target?.kind === "post" ? target : undefined);
  const dmTarget = $derived(target?.kind === "dm" ? target : undefined);
  const circleTarget = $derived(target?.kind === "circle" ? target : undefined);
  const agentTarget = $derived(target?.kind === "agent" ? target : undefined);

  const _postPrefetch = usePrefetch(() => ({
    queries: postTarget ? queries.posts.thisPost({ postId: postTarget.postId }) : undefined,
    ttl: "1m",
  }));

  const _watermarkPrefetch = usePrefetch(() => ({
    queries: postTarget ? queries.posts.isSubscribed({ postId: postTarget.postId }) : undefined,
    ttl: "1m",
  }));

  const targetPostQuery = useZeroQuery(() =>
    postTarget ? queries.posts.thisPost({ postId: postTarget.postId }) : undefined,
  );
  const eventArgs = $derived.by(() => {
    const teamId = targetPostQuery.current?.teamId;
    if (postTarget === undefined || teamId === undefined) return undefined;
    return { postId: postTarget.postId, teamId };
  });

  const _eventsPrefetch = usePrefetch(() => ({
    queries: eventArgs ? getInitialConversationEventPageQuery(eventArgs) : undefined,
    ttl: "1m",
  }));

  const singleArgs = $derived.by(() => {
    const teamId = targetPostQuery.current?.teamId;
    if (postTarget?.replyId === undefined || teamId === undefined) return undefined;
    return { postId: postTarget.postId, teamId, replyId: postTarget.replyId };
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

  const _dmPersonPrefetch = usePrefetch(() => ({
    queries: dmTarget ? queries.people.person({ memberId: dmTarget.memberId }) : undefined,
    ttl: "1m",
  }));

  const _dmConversationPrefetch = usePrefetch(() => ({
    queries: dmTarget
      ? queries.people.conversation({ fromMemberId: dmTarget.memberId })
      : undefined,
    ttl: "1m",
  }));

  const _dmMessagesPrefetch = usePrefetch(() => ({
    queries: dmTarget ? getInitialDmMessagesQuery({ personId: dmTarget.memberId }) : undefined,
    ttl: "1m",
  }));

  const _circlePrefetch = usePrefetch(() => ({
    queries: circleTarget
      ? queries.circles.thisCircle({ circleSlug: circleTarget.circleSlug })
      : undefined,
    ttl: "1m",
  }));

  const circleQuery = useZeroQuery(() =>
    circleTarget ? queries.circles.thisCircle({ circleSlug: circleTarget.circleSlug }) : undefined,
  );

  useCircleFeedPrefetch({
    getTarget: () =>
      circleTarget
        ? { circleSlug: circleTarget.circleSlug, teamId: circleQuery.current?.id }
        : undefined,
    ttl: "1m",
  });

  const _agentConversationPrefetch = usePrefetch(() => ({
    queries: agentTarget ? queries.ai.conversation({ id: agentTarget.conversationId }) : undefined,
    ttl: "1m",
  }));

  const _agentEventsPrefetch = usePrefetch(() => ({
    queries: agentTarget
      ? getInitialAgentConversationEventPageQuery({ conversationId: agentTarget.conversationId })
      : undefined,
    ttl: "1m",
  }));

  const _agentQueuedMessagesPrefetch = usePrefetch(() => ({
    queries: agentTarget
      ? queries.ai.queuedMessages({ conversationId: agentTarget.conversationId })
      : undefined,
    ttl: "1m",
  }));
};
