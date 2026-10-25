<script lang="ts">
  import { queries } from "@reintersect/zero";
  import { usePrefetch } from "@reintersect/zero-svelte";
  import { INTENT_PREFETCH_TTL } from "$lib/prefetches/usePrefetchIntent.svelte";

  interface Props {
    personId: string;
  }

  const { personId }: Props = $props();

  usePrefetch(() => ({
    queries: queries.people.personById({ personId }),
    ttl: INTENT_PREFETCH_TTL,
  }));
  usePrefetch(() => ({
    queries: queries.people.mergeSuggestions({ personId }),
    ttl: INTENT_PREFETCH_TTL,
  }));
  usePrefetch(() => ({ queries: queries.people.promises({ personId }), ttl: INTENT_PREFETCH_TTL }));
  usePrefetch(() => ({
    queries: queries.conversation.externalWaitsForPerson({ personId }),
    ttl: INTENT_PREFETCH_TTL,
  }));
  usePrefetch(() => ({
    queries: queries.people.personMetIn({ personId }),
    ttl: INTENT_PREFETCH_TTL,
  }));
</script>
