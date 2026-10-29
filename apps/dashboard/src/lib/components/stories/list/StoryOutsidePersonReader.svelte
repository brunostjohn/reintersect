<script lang="ts">
  import type { CardReads } from "$lib/components/circleChat/chat/streamCards.svelte";
  import type { StoryOutsideRead } from "./types";
  import { queries } from "@reintersect/zero";
  import { Array, Option } from "effect";
  import { onDestroy, untrack } from "svelte";
  import { STREAM_CARD_TTL, useCardRead } from "$lib/components/circleChat/chat/streamCards.svelte";
  import { useZeroQuery } from "$lib/components/zero";

  interface Props {
    reads: CardReads<StoryOutsideRead>;
    personId: string;
  }

  const { reads, personId }: Props = $props();

  const query = useZeroQuery(() => queries.stories.waitingPeople({ personIds: [personId] }), {
    ttl: STREAM_CARD_TTL,
  });
  const person = $derived(
    Option.getOrUndefined(Array.findFirst(query.current ?? [], ({ id }) => id === personId)),
  );
  const read = useCardRead({
    query: {
      get current() {
        return person;
      },
      get complete() {
        return query.complete;
      },
      get error() {
        return query.error;
      },
    },
    label: ({ name }) => ({ name }),
  });

  onDestroy(untrack(() => reads.register(personId, read)));
</script>
