<script lang="ts">
  import {
    getInitialDmMessageCursorsQuery,
    getInitialDmMessagesQuery,
    queries,
  } from "@reintersect/zero";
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
    queries: getInitialDmMessagesQuery({ personId: id }),
  }));

  const _messageCursorsWithPersonPrefetch = usePrefetch(() => ({
    queries: getInitialDmMessageCursorsQuery({ personId: id }),
  }));
</script>
