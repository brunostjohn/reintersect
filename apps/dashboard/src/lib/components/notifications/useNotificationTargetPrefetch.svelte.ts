import { getInitialDmMessagesQuery, queries } from "@reintersect/zero";
import { usePrefetch } from "@reintersect/zero-svelte";
import { useZeroQuery } from "$lib/components/zero";
import { DASHBOARD_URL } from "$lib/constants";
import { useAgentConversationPrefetch } from "$lib/prefetches/useAgentConversationPrefetch.svelte";
import { useAppConversationPrefetch } from "$lib/prefetches/useAppConversationPrefetch.svelte";
import { useCircleEntryPrefetch } from "$lib/prefetches/useCircleEntryPrefetch.svelte";
import { useCircleFeedPrefetch } from "$lib/prefetches/useCircleFeedPrefetch.svelte";
import { usePostPrefetch } from "$lib/prefetches/usePostPrefetch.svelte";
import { resolveNotificationPrefetchTarget } from "./notificationTarget";

export const useNotificationTargetPrefetch = (
  getRedirectUrl: () => string | null | undefined,
  includeEntryData: () => boolean = () => false,
) => {
  const target = $derived(resolveNotificationPrefetchTarget(getRedirectUrl(), DASHBOARD_URL));

  const postTarget = $derived(target?.kind === "post" ? target : undefined);
  const dmTarget = $derived(target?.kind === "dm" ? target : undefined);
  const circleTarget = $derived(target?.kind === "circle" ? target : undefined);
  const circleAppsTarget = $derived(target?.kind === "circleApps" ? target : undefined);
  const agentTarget = $derived(target?.kind === "agent" ? target : undefined);
  const circleSlug = $derived(target && "circleSlug" in target ? target.circleSlug : undefined);
  const memberships = useZeroQuery(() => (circleSlug ? queries.circles.myCircles() : undefined), {
    ttl: "1m",
  });
  const cachedCircle = $derived(
    memberships.stale
      ? undefined
      : memberships.current?.find(({ team }) => team?.slug === circleSlug)?.team,
  );

  usePostPrefetch(() => ({
    active: postTarget !== undefined,
    postId: postTarget?.postId,
    teamId: cachedCircle?.id,
    replyId: postTarget?.replyId,
    includeAgentRuns: true,
    includeEntryData: includeEntryData(),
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
    queries:
      circleSlug && (circleTarget || circleAppsTarget)
        ? queries.circles.thisCircle({ circleSlug })
        : undefined,
    ttl: "1m",
  }));

  const circleQuery = useZeroQuery(
    () =>
      circleSlug && (circleTarget || circleAppsTarget) && !cachedCircle
        ? queries.circles.findBySlug({ teamSlug: circleSlug })
        : undefined,
    { ttl: "1m" },
  );
  const circle = $derived(
    cachedCircle ??
      (!circleQuery.stale && circleQuery.current?.slug === circleSlug
        ? circleQuery.current
        : undefined),
  );

  useCircleFeedPrefetch({
    getTarget: () =>
      circleTarget && circle
        ? { circleSlug: circleTarget.circleSlug, teamId: circle.id }
        : undefined,
    ttl: "1m",
  });

  useCircleEntryPrefetch(() => ({
    target:
      circleTarget && circle
        ? { circleSlug: circleTarget.circleSlug, teamId: circle.id }
        : undefined,
    ttl: "1m",
  }));

  useAppConversationPrefetch(() => ({
    target:
      circleAppsTarget && circle
        ? {
            teamId: circle.id,
            streamId: circleAppsTarget.streamId,
            showAll: circleAppsTarget.showAll,
          }
        : undefined,
    ttl: "1m",
  }));

  useAgentConversationPrefetch(() => ({
    id: agentTarget?.conversationId,
    ttl: "1m",
  }));
};
