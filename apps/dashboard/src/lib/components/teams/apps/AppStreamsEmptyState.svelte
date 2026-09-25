<script lang="ts">
  import { Button } from "@reintersect/ui";
  import { onMount } from "svelte";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { analytics } from "$lib/analytics";

  interface Props {
    isAdmin: boolean;
    teamSlug: string;
  }

  const { isAdmin, teamSlug }: Props = $props();

  const settingsHref = $derived(resolve(`/settings/circle/${teamSlug}/apps?new=1`));

  const openSettings = (event: MouseEvent) => {
    event.preventDefault();
    void goto(settingsHref, { state: { settingsReturnMeToUrl: page.url.pathname } });
  };

  onMount(() => {
    analytics.capture("empty_state_shown", { kind: "app_streams", is_admin: isAdmin });
  });
</script>

<div class="flex flex-col items-center gap-4 rounded-xl border border-border/70 px-4 py-10">
  <p class="text-center text-sm text-muted-foreground">No app streams in this circle.</p>
  {#if isAdmin}
    <Button variant="outline" size="sm" href={settingsHref} onclick={openSettings}>
      Add an app stream
    </Button>
  {/if}
</div>
