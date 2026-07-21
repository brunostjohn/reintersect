<script lang="ts">
  import { queries } from "@reintersect/zero";
  import { usePrefetch } from "@reintersect/zero-svelte";

  interface Props {
    id: string;
  }

  const { id }: Props = $props();

  const _personPrefetch = usePrefetch(() => ({
    queries: queries.people.person({ memberId: id }),
  }));

  const _messagesWithPersonPrefetch = usePrefetch(() => ({
    queries: queries.people.messagesPaginated({
      personId: id,
      dir: "backward",
      limit: 100,
    }),
  }));
</script>
