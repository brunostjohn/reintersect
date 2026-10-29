<script lang="ts">
  import type { CardReads } from "$lib/components/circleChat/chat/streamCards.svelte";
  import type { StoryPersonRead } from "./types";
  import { queries } from "@reintersect/zero";
  import { onDestroy, untrack } from "svelte";
  import { STREAM_CARD_TTL, useCardRead } from "$lib/components/circleChat/chat/streamCards.svelte";
  import { memberAuthor } from "$lib/components/circleChat/rowLabels";
  import { useZeroQuery } from "$lib/components/zero";

  interface Props {
    reads: CardReads<StoryPersonRead>;
    memberId: string;
    viewerId: string;
  }

  const { reads, memberId, viewerId }: Props = $props();

  const query = useZeroQuery(() => queries.people.person({ memberId }), { ttl: STREAM_CARD_TTL });
  const read = useCardRead({
    query,
    label: (member) => ({
      name: memberAuthor(member, { memberId, viewerId }).shortName,
      user: member.user ?? null,
    }),
  });

  onDestroy(untrack(() => reads.register(memberId, read)));
</script>
