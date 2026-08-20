<script lang="ts">
  import type { LayoutProps } from "./$types";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { useAgentsFeature } from "$lib/hooks";

  const { children }: LayoutProps = $props();

  const agentsFeature = useAgentsFeature();
  const agentsState = $derived.by(() => {
    if (!agentsFeature.resolved) return "loading";

    return agentsFeature.enabled ? "enabled" : "disabled";
  });

  $effect(() => {
    if (agentsState !== "disabled") return;

    void goto(resolve("/settings"), { replaceState: true, state: { ...page.state } });
  });
</script>

{#if agentsState === "enabled"}
  {@render children()}
{:else if agentsState === "disabled"}
  <p class="mx-auto flex min-h-80 items-center px-4 text-sm text-muted-foreground" role="status">
    Returning to settings…
  </p>
{/if}
