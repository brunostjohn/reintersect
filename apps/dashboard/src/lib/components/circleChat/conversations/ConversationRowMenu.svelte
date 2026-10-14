<script lang="ts">
  import type { PublicLinkSource } from "@reintersect/effect/publicLinks";
  import type { ConversationCard } from "$lib/components/circleChat/types";
  import { queries } from "@reintersect/zero";
  import ConversationMenuItems from "$lib/components/circleChat/corrections/ConversationMenuItems.svelte";
  import PaneMenuItems from "$lib/components/circleChat/pane/PaneMenuItems.svelte";
  import { useZeroQuery } from "$lib/components/zero";

  interface Props {
    card: ConversationCard;
    teamId: string;
    teamSlug: string;
    hasDecision: boolean;
    onrename: () => void;
    onsharepublicly: (source: PublicLinkSource) => void;
    onclose: () => void;
  }

  const { card, teamId, teamSlug, hasDecision, onrename, onsharepublicly, onclose }: Props =
    $props();

  const postQuery = useZeroQuery(() => queries.posts.thisPost({ postId: card.postId }));
  const post = $derived(
    !postQuery.stale && postQuery.current?.id === card.postId ? postQuery.current : undefined,
  );
</script>

{#snippet postItems()}
  {#if post}
    <PaneMenuItems {post} {teamSlug} onSharePublicly={onsharepublicly} />
  {/if}
{/snippet}

<ConversationMenuItems
  {card}
  {teamId}
  {hasDecision}
  children={post ? postItems : undefined}
  {onrename}
  {onclose}
/>
