<script lang="ts">
  import type { CardReads } from "$lib/components/circleChat/chat/streamCards.svelte";
  import type { AppLogCardRead } from "./types";
  import { queries } from "@reintersect/zero";
  import { onDestroy, untrack } from "svelte";
  import { STREAM_CARD_TTL, useCardRead } from "$lib/components/circleChat/chat/streamCards.svelte";
  import { useZeroQuery } from "$lib/components/zero";

  interface Props {
    reads: CardReads<AppLogCardRead>;
    teamId: string;
    postId: string;
  }

  const { reads, teamId, postId }: Props = $props();

  const query = useZeroQuery(() => queries.circleChat.streamCard({ teamId, postId }), {
    ttl: STREAM_CARD_TTL,
  });
  const read = useCardRead({ query, label: () => null });

  onDestroy(untrack(() => reads.register(postId, read)));
</script>
