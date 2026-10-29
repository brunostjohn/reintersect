<script lang="ts">
  import type { ReintersectReferenceTarget } from "@reintersect/effect/schema";
  import type { NavigationTarget } from "#svelte/navigation/types.ts";
  import { useNavigationPrefetch } from "#svelte/navigation/useNavigationPrefetch.svelte.ts";
  import { useReintersectReference } from "./useReintersectReference.svelte.ts";

  interface Props {
    details: ReintersectReferenceTarget;
  }

  const { details }: Props = $props();

  const reference = useReintersectReference(() => details);
  const target = $derived.by<NavigationTarget | undefined>(() => {
    const { post } = reference;
    if (details.kind === "post" && post?.id === details.identifier && post.teamId && post.href)
      return { kind: "post", id: post.id, teamId: post.teamId, href: post.href };

    const { decision } = reference;
    if (
      details.kind === "decision" &&
      decision?.id === details.identifier &&
      decision.post?.teamId &&
      decision.href
    )
      return {
        kind: "post",
        id: decision.postId,
        teamId: decision.post.teamId,
        href: decision.href,
      };

    const { conversation } = reference;
    if (details.kind === "agent" && conversation)
      return { kind: "agent", id: details.identifier, href: conversation.href };

    const { person } = reference;
    if (person) return { kind: "person", id: person.id, href: person.href };

    const { circle } = reference;
    if (circle) return { kind: "circle", id: circle.id, slug: circle.slug, href: circle.href };

    return undefined;
  });
  useNavigationPrefetch(() => target);
</script>
