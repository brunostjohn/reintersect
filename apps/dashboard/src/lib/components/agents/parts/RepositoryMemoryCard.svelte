<script lang="ts">
  import { createQuery } from "@tanstack/svelte-query";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useMemoryExtrasFeature } from "$lib/hooks";
  import RepositoryMemoryCardBlock from "./RepositoryMemoryCardBlock.svelte";
  import { repositoryMemoryCardQueryOptions } from "./repositoryMemoryCardQuery";

  interface Props {
    repositoryId: string;
    fullName: string;
  }

  const { repositoryId, fullName }: Props = $props();

  const auth = useAuthContext();
  const extras = useMemoryExtrasFeature();
  const cardQuery = createQuery(() => ({
    ...repositoryMemoryCardQueryOptions({ orgId: auth.orgId, repositoryId }),
    enabled: extras.current,
  }));

  const ready = $derived(!cardQuery.isError && cardQuery.data !== undefined);
</script>

{#if extras.current}
  <RepositoryMemoryCardBlock {repositoryId} {fullName} card={cardQuery.data ?? null} {ready} />
{/if}
