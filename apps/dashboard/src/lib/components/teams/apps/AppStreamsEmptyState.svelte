<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { onMount } from "svelte";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { analytics } from "$lib/analytics";

  interface Props {
    isAdmin: boolean;
    teamSlug: string;
    onadd?: () => void;
  }

  const { isAdmin, teamSlug, onadd }: Props = $props();

  const settingsHref = $derived(resolve(`/settings/circle/${teamSlug}/webhooks?new=1`));

  const openSettings = (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;

    event.preventDefault();
    if (onadd) {
      onadd();
      return;
    }

    void goto(settingsHref, { state: { settingsReturnMeToUrl: page.url.pathname } });
  };

  onMount(() => {
    analytics.capture("empty_state_shown", { kind: "app_streams", is_admin: isAdmin });
  });
</script>

<div class="flex flex-col items-center gap-4 rounded-xl border border-border/70 px-4 py-10">
  <p class="text-center text-sm text-muted-foreground">{m.circles_apps_empty()}</p>
  {#if isAdmin}
    <Button variant="outline" size="sm" href={settingsHref} onclick={openSettings}>
      {m.circles_apps_empty_add()}
    </Button>
  {/if}
</div>
