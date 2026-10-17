<script lang="ts">
  import type { RowContext } from "$lib/components/circleChat/rowSources";
  import type { StreamCards } from "./streamCards.svelte";
  import RelatedCardReader from "./RelatedCardReader.svelte";
  import StreamCardReader from "./StreamCardReader.svelte";

  interface Props {
    cards: Pick<StreamCards, "conversationIds" | "relatedIds" | "conversations" | "related">;
    teamId: string;
    context: RowContext;
  }

  const { cards, teamId, context }: Props = $props();
</script>

{#each cards.conversationIds as postId (postId)}
  <StreamCardReader reads={cards.conversations} {teamId} {postId} {context} />
{/each}

{#each cards.relatedIds as postId (postId)}
  <RelatedCardReader reads={cards.related} {postId} {context} />
{/each}
