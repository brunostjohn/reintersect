<script lang="ts">
  import { DM_MESSAGES_PAGE_SIZE, getDmMessagesPageQuery, queries } from "@reintersect/zero";
  import { usePrefetch } from "@reintersect/zero-svelte";
  import { INTENT_PREFETCH_TTL } from "$lib/prefetches/usePrefetchIntent.svelte";

  interface Props {
    id: string;
  }

  const { id }: Props = $props();

  const _personPrefetch = usePrefetch(() => ({
    ttl: INTENT_PREFETCH_TTL,
    queries: queries.people.person({ memberId: id }),
  }));

  const _conversationPrefetch = usePrefetch(() => ({
    ttl: INTENT_PREFETCH_TTL,
    queries: queries.people.conversation({ fromMemberId: id }),
  }));

  const _messagesWithPersonPrefetch = usePrefetch(() => ({
    ttl: INTENT_PREFETCH_TTL,
    queries: getDmMessagesPageQuery({
      personId: id,
      dir: "backward",
      limit: DM_MESSAGES_PAGE_SIZE,
      start: null,
    }),
  }));
</script>
