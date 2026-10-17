<script lang="ts">
  import type { RowContext } from "$lib/components/circleChat/rowSources";
  import type { CardReads, StreamCardRead } from "./streamCards.svelte";
  import { queries } from "@reintersect/zero";
  import { onDestroy, untrack } from "svelte";
  import { streamLabel } from "$lib/components/circleChat/rows";
  import { useZeroQuery } from "$lib/components/zero";
  import { STREAM_CARD_TTL, useCardRead } from "./streamCards.svelte";

  interface Props {
    reads: CardReads<StreamCardRead>;
    teamId: string;
    postId: string;
    context: RowContext;
  }

  const { reads, teamId, postId, context }: Props = $props();

  const query = useZeroQuery(() => queries.circleChat.streamCard({ teamId, postId }), {
    ttl: STREAM_CARD_TTL,
  });
  const read = useCardRead({ query, label: (card) => streamLabel(card, context) });

  onDestroy(untrack(() => reads.register(postId, read)));
</script>
