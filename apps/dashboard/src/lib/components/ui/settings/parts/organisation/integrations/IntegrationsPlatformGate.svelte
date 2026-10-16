<script lang="ts">
  import type { Snippet } from "svelte";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { useIntegrationsFlag } from "$lib/components/apps/useIntegrationsFlag.svelte";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();

  const platform = useIntegrationsFlag();

  $effect(() => {
    if (platform.state !== "disabled") return;

    void goto(resolve("/settings/workspace/integrations"), {
      replaceState: true,
      state: { ...page.state },
    });
  });
</script>

{#if platform.enabled}
  {@render children()}
{/if}
