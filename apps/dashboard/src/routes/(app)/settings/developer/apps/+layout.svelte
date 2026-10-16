<script lang="ts">
  import type { LayoutProps } from "./$types";
  import { m } from "@reintersect/copy/messages";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { useIntegrationsFlag } from "$lib/components/apps/useIntegrationsFlag.svelte";

  const { children }: LayoutProps = $props();

  const integrationsFlag = useIntegrationsFlag();

  $effect(() => {
    if (integrationsFlag.state !== "disabled") return;

    void goto(resolve("/settings"), { replaceState: true, state: { ...page.state } });
  });
</script>

{#if integrationsFlag.state === "enabled"}
  {@render children()}
{:else if integrationsFlag.state === "disabled"}
  <p class="mx-auto flex min-h-80 items-center px-4 text-sm text-muted-foreground" role="status">
    {m.apps_unavailable()}
  </p>
{/if}
