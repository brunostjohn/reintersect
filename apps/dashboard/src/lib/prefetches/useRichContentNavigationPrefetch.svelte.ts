import type { NavigationTarget } from "@reintersect/tiptap-svelte";
import { getInitialDmMessagesQuery, queries } from "@reintersect/zero";
import { usePrefetch } from "@reintersect/zero-svelte";
import { preloadCode } from "$app/navigation";
import { useAgentConversationPrefetch } from "./useAgentConversationPrefetch.svelte";
import { useCircleFeedPrefetch } from "./useCircleFeedPrefetch.svelte";
import { usePostPrefetch } from "./usePostPrefetch.svelte";
import { INTENT_PREFETCH_TTL } from "./usePrefetchIntent.svelte";

export const useRichContentNavigationPrefetch = (getTarget: () => NavigationTarget | undefined) => {
  const target = $derived(getTarget());
  const post = $derived(target?.kind === "post" ? target : undefined);
  const person = $derived(target?.kind === "person" ? target : undefined);
  const circle = $derived(target?.kind === "circle" ? target : undefined);
  const agent = $derived(target?.kind === "agent" ? target : undefined);

  usePostPrefetch(() => ({
    active: post !== undefined,
    postId: post?.id,
    teamId: post?.teamId,
    replyId: post?.replyId,
    ttl: INTENT_PREFETCH_TTL,
  }));
  useAgentConversationPrefetch(() => ({ id: agent?.id, ttl: INTENT_PREFETCH_TTL }));
  useCircleFeedPrefetch({
    getTarget: () => (circle ? { circleSlug: circle.slug, teamId: circle.id } : undefined),
    ttl: INTENT_PREFETCH_TTL,
  });
  usePrefetch(() => ({
    queries: circle ? queries.circles.findBySlug({ teamSlug: circle.slug }) : undefined,
    ttl: INTENT_PREFETCH_TTL,
  }));
  usePrefetch(() => ({
    queries: circle ? queries.circles.meMember({ teamSlug: circle.slug }) : undefined,
    ttl: INTENT_PREFETCH_TTL,
  }));
  usePrefetch(() => ({
    queries: person ? queries.people.conversation({ fromMemberId: person.id }) : undefined,
    ttl: INTENT_PREFETCH_TTL,
  }));
  usePrefetch(() => ({
    queries: person ? getInitialDmMessagesQuery({ personId: person.id }) : undefined,
    ttl: INTENT_PREFETCH_TTL,
  }));

  $effect(() => {
    if (target) void preloadCode(target.href).catch(() => undefined);
  });
};
