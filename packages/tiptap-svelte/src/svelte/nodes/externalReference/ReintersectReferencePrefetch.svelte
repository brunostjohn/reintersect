<script lang="ts">
  import type { ReintersectReferenceTarget } from "@reintersect/effect/schema";
  import type { NavigationTarget } from "#svelte/navigation/types.ts";
  import {
    agentConversationPath,
    conversationPath,
    formatDecisionPermalinkHash,
  } from "@reintersect/effect/schema";
  import { useNavigationPrefetch } from "#svelte/navigation/useNavigationPrefetch.svelte.ts";
  import { useReintersectReference } from "./useReintersectReference.svelte.ts";

  interface Props {
    details: ReintersectReferenceTarget;
  }

  const { details }: Props = $props();

  const reference = useReintersectReference(() => details);
  const target = $derived.by<NavigationTarget | undefined>(() => {
    const { post } = reference;
    if (details.kind === "post" && post?.id === details.identifier && post.team)
      return {
        kind: "post",
        id: post.id,
        teamId: post.teamId,
        href: conversationPath({ postId: post.id, teamSlug: post.team.slug }),
      };

    const { decision } = reference;
    if (details.kind === "decision" && decision?.id === details.identifier && decision.post?.team)
      return {
        kind: "post",
        id: decision.postId,
        teamId: decision.post.teamId,
        href: `${conversationPath({ postId: decision.postId, teamSlug: decision.post.team.slug })}${formatDecisionPermalinkHash(decision.id)}`,
      };

    const { conversation } = reference;
    if (details.kind === "agent" && conversation?.id === details.identifier)
      return {
        kind: "agent",
        id: conversation.id,
        href: agentConversationPath({ conversationId: conversation.id }),
      };

    return undefined;
  });
  useNavigationPrefetch(() => target);
</script>
