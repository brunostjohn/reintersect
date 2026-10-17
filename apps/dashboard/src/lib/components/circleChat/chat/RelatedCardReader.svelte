<script lang="ts">
  import type { RowContext } from "$lib/components/circleChat/rowSources";
  import type { CardReads, RelatedCardRead } from "./streamCards.svelte";
  import { queries } from "@reintersect/zero";
  import { onDestroy, untrack } from "svelte";
  import { relatedConversation } from "$lib/components/circleChat/rowMachine";
  import { useZeroQuery } from "$lib/components/zero";
  import { STREAM_CARD_TTL, useCardRead } from "./streamCards.svelte";

  interface Props {
    reads: CardReads<RelatedCardRead>;
    postId: string;
    context: RowContext;
  }

  const { reads, postId, context }: Props = $props();

  const query = useZeroQuery(() => queries.circleChat.relatedCard({ postId }), {
    ttl: STREAM_CARD_TTL,
  });
  const read = useCardRead({ query, label: (card) => relatedConversation(card, context) });

  onDestroy(untrack(() => reads.register(postId, read)));
</script>
