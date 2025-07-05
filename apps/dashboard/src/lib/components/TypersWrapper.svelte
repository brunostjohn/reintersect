<script lang="ts">
  import { Typers } from "@reintersect/ui";
  import { eden } from "$lib/backendClient";

  interface Props {
    typers?: string[];
    class?: string;
  }

  const { typers = [], class: className }: Props = $props();

  const membersQuery = $derived(
    eden.member.batch.get.createQuery({
      query: { ids: typers },
    })
  );

  const members = $derived.by(() => {
    const data = $membersQuery.data;
    return data ? Object.values(data) : [];
  });
</script>

<Typers {members} class={className} />
