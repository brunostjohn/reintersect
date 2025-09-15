<script lang="ts">
  import type { Snippet } from "svelte";
  import { useSession } from "$lib/hooks";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();

  const session = useSession();
</script>

{#if $session.data?.member?.id && $session.data?.session.activeOrganizationId}
  {@render children()}
{/if}
