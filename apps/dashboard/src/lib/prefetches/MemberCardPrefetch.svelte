<script lang="ts">
  import { queries } from "@reintersect/zero";
  import { usePrefetch } from "@reintersect/zero-svelte";
  import { INTENT_PREFETCH_TTL } from "$lib/prefetches/usePrefetchIntent.svelte";

  interface Props {
    memberId: string;
  }

  const { memberId }: Props = $props();

  usePrefetch(() => ({ queries: queries.people.person({ memberId }), ttl: INTENT_PREFETCH_TTL }));
  usePrefetch(() => ({
    queries: queries.memberProfile.byMember({ memberId }),
    ttl: INTENT_PREFETCH_TTL,
  }));
</script>
