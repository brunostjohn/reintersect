<script lang="ts">
  import { DM_MESSAGES_PAGE_SIZE, getDmMessagesPageQuery, queries } from "@reintersect/zero";
  import { usePrefetch } from "@reintersect/zero-svelte";

  interface Props {
    id: string;
  }

  const { id }: Props = $props();

  const _personPrefetch = usePrefetch(() => ({
    queries: queries.people.person({ memberId: id }),
  }));

  const _conversationPrefetch = usePrefetch(() => ({
    queries: queries.people.conversation({ fromMemberId: id }),
  }));

  const _messagesWithPersonPrefetch = usePrefetch(() => ({
    queries: getDmMessagesPageQuery({
      personId: id,
      dir: "backward",
      limit: DM_MESSAGES_PAGE_SIZE,
      start: null,
    }),
  }));
</script>
