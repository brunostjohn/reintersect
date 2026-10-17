<script lang="ts">
  import Maximize2 from "@lucide/svelte/icons/maximize-2";
  import { m } from "@reintersect/copy/messages";
  import { Button, Tooltip } from "@reintersect/ui";
  import { watch } from "runed";
  import { prefersReducedMotion } from "svelte/motion";
  import { fade } from "svelte/transition";
  import { resolve } from "$app/paths";
  import PanelErrorState from "$lib/components/agents/panel/PanelErrorState.svelte";
  import { DevAppNotices, DevSurfaces, PlaygroundData } from "$lib/components/apps/playground";
  import AppSwitcher from "./AppSwitcher.svelte";
  import { useConversationApps } from "./conversationApps.svelte";

  interface Props {
    active: boolean;
  }

  const { active }: Props = $props();

  const apps = useConversationApps();
  const playground = new PlaygroundData({ appId: () => apps?.selected?.appId ?? "" });

  const ICON_BUTTON_CLASS =
    "size-8 shrink-0 rounded-md p-0 text-muted-foreground hover:bg-muted/50 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-0";

  let seen = $state(false);

  const selected = $derived(apps?.selected);
  const version = $derived(playground.view?.version.number);
  const reveal = $derived({ duration: prefersReducedMotion.current ? 0 : 160 });

  watch(
    () => active,
    (isActive) => {
      if (isActive) seen = true;
    },
  );
</script>

<div class="flex h-full flex-col bg-background" data-app-tab>
  <div class="flex h-10 shrink-0 items-center gap-1 border-b border-border/70 px-1.5">
    {#if apps && selected}
      <div class="flex min-w-0 flex-1 items-center" in:fade={reveal}>
        <AppSwitcher apps={apps.apps} {selected} onSelect={apps.select} />
      </div>
      {#if version !== undefined}
        {#key version}
          <span
            class="shrink-0 px-1.5 text-xs text-muted-foreground tabular-nums"
            title={m.apps_playground_version_label()}
            data-app-version
            in:fade={reveal}
          >
            {m.apps_versions_number({ number: version })}
          </span>
        {/key}
      {/if}
      <Tooltip.Root delayDuration={700}>
        <Tooltip.Trigger>
          {#snippet child({ props })}
            <Button
              {...props}
              variant="ghost"
              href={resolve(`/dev/${selected.appId}`)}
              aria-label={m.agents_panel_app_open_full_page()}
              class={ICON_BUTTON_CLASS}
            >
              <Maximize2 class="size-4" aria-hidden="true" />
            </Button>
          {/snippet}
        </Tooltip.Trigger>
        <Tooltip.Content>{m.agents_panel_app_open_full_page()}</Tooltip.Content>
      </Tooltip.Root>
    {/if}
  </div>

  <div class="relative min-h-0 flex-1">
    {#if apps?.failed}
      <PanelErrorState message={m.agents_panel_app_load_failed()} onRetry={apps.retry} />
    {:else if selected && seen}
      {#key selected.appId}
        <div class="h-full overflow-y-auto overscroll-contain" data-app-tab-scroll>
          {#if playground.view}
            <div class="@container/playground flex min-w-0 flex-col gap-6 px-4 pb-10 pt-4">
              <DevSurfaces
                appId={playground.view.app.id}
                installId={playground.view.installId}
                manifest={playground.view.manifest}
              />
            </div>
          {:else}
            <DevAppNotices status={playground.status} heading="h2" />
          {/if}
        </div>
      {/key}
    {:else if selected === undefined}
      <p class="sr-only" role="status">{m.apps_playground_loading()}</p>
    {/if}
  </div>
</div>
