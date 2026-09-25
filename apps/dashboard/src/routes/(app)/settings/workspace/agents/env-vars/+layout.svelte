<script lang="ts">
  import type { LayoutProps } from "./$types";
  import { m } from "@reintersect/copy/messages";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { dev } from "$lib/constants";
  import { useFeatureFlag, usePosthogIdentified } from "$lib/hooks";

  const { children }: LayoutProps = $props();

  const agentsFlag = useFeatureFlag(
    () => "agents",
    () => ({ inDevValue: true, fallbackValue: false }),
  );
  const identified = usePosthogIdentified();

  const agentsState = $derived.by(() => {
    if (!(dev || (identified.current && agentsFlag.flagResolved))) return "loading";

    return agentsFlag.flagValue ? "enabled" : "disabled";
  });

  $effect(() => {
    if (agentsState !== "disabled") return;

    void goto(resolve("/settings/workspace/agents"), {
      replaceState: true,
      state: { ...page.state },
    });
  });
</script>

{#if agentsState === "enabled"}
  {@render children()}
{:else if agentsState === "disabled"}
  <p class="mx-auto flex min-h-80 items-center px-4 text-sm text-muted-foreground" role="status">
    {m.settings_agents_workspace_env_vars_unavailable()}
  </p>
{/if}
