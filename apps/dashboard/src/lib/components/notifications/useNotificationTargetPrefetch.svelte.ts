import { getInitialDmMessagesQuery, queries } from "@reintersect/zero";
import { usePrefetch } from "@reintersect/zero-svelte";
import { useZeroQuery } from "$lib/components/zero";
import { DASHBOARD_URL } from "$lib/constants";
import { useAgentConversationPrefetch } from "$lib/prefetches/useAgentConversationPrefetch.svelte";
import { useCircleFeedPrefetch } from "$lib/prefetches/useCircleFeedPrefetch.svelte";
import { usePostPrefetch } from "$lib/prefetches/usePostPrefetch.svelte";
import { resolveNotificationPrefetchTarget } from "./notificationTarget";

export const useNotificationTargetPrefetch = (getRedirectUrl: () => string | null | undefined) => {
  const target = $derived(resolveNotificationPrefetchTarget(getRedirectUrl(), DASHBOARD_URL));

  const postTarget = $derived(target?.kind === "post" ? target : undefined);
  const dmTarget = $derived(target?.kind === "dm" ? target : undefined);
  const circleTarget = $derived(target?.kind === "circle" ? target : undefined);
  const agentTarget = $derived(target?.kind === "agent" ? target : undefined);
  const circleSlug = $derived(
    target?.kind === "circle" || target?.kind === "circleApps" ? target.circleSlug : undefined,
  );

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
    queries: circleSlug ? queries.circles.thisCircle({ circleSlug }) : undefined,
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

  useAgentConversationPrefetch(() => ({
    id: agentTarget?.conversationId,
    ttl: "1m",
  }));
};
