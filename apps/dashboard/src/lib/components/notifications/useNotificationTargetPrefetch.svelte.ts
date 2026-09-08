import {
  getInitialAgentConversationEventPageQuery,
  getInitialDmMessagesQuery,
  queries,
} from "@reintersect/zero";
import { usePrefetch } from "@reintersect/zero-svelte";
import { useZeroQuery } from "$lib/components/zero";
import { DASHBOARD_URL } from "$lib/constants";
import { useCircleFeedPrefetch } from "$lib/prefetches/useCircleFeedPrefetch.svelte";
import { usePostPrefetch } from "$lib/prefetches/usePostPrefetch.svelte";
import { resolveNotificationPrefetchTarget } from "./notificationTarget";

export const useNotificationTargetPrefetch = (getRedirectUrl: () => string | null | undefined) => {
  const target = $derived(resolveNotificationPrefetchTarget(getRedirectUrl(), DASHBOARD_URL));

  const postTarget = $derived(target?.kind === "post" ? target : undefined);
  const dmTarget = $derived(target?.kind === "dm" ? target : undefined);
  const circleTarget = $derived(target?.kind === "circle" ? target : undefined);
  const agentTarget = $derived(target?.kind === "agent" ? target : undefined);

  usePostPrefetch(() => ({
    active: postTarget !== undefined,
    postId: postTarget?.postId,
    replyId: postTarget?.replyId,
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

  const circleQuery = useZeroQuery(
    () =>
      circleTarget
        ? queries.circles.thisCircle({ circleSlug: circleTarget.circleSlug })
        : undefined,
    { ttl: "1m" },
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
