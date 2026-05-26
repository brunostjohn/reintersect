<script lang="ts">
  import { queries } from "@reintersect/backend/zero";
  import { usePrefetch } from "$lib/hooks";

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
