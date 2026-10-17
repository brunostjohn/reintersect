<script lang="ts">
  import type { AppBuilderApp } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { useAppTabNavigator } from "$lib/components/agents/panel/app/appTabNavigator.svelte";
  import { AppLogo } from "$lib/components/apps";

  interface Props {
    app: AppBuilderApp;
    versionNumber: number;
    playgroundHref: string;
  }

  const { app, versionNumber, playgroundHref }: Props = $props();

  const titleId = $props.id();
  const appTabs = useAppTabNavigator();

  const openInPanel = (event: MouseEvent) => {
    const modified = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;

    if (appTabs === undefined || event.button !== 0 || modified) return;
    if (appTabs.open({ appId: app.appId, source: "card" })) event.preventDefault();
  };
</script>

<section
  aria-labelledby={titleId}
  class="bg-muted/40 flex items-center gap-2.5 rounded-xl p-3 text-[13px] leading-[1.4]"
>
  <AppLogo appId={app.appId} name={app.name} iconAssetId={app.iconAssetId} />
  <div class="flex min-w-0 flex-1 flex-col">
    <p id={titleId} class="text-foreground truncate text-sm leading-5 font-medium">{app.name}</p>
    <p class="text-muted-foreground text-xs tabular-nums">
      {m.agent_approvals_app_preview_version({ version: versionNumber })}
    </p>
  </div>
  <Button
    size="sm"
    class="h-8 shrink-0 rounded-full"
    href={playgroundHref}
    onclick={openInPanel}
    data-app-preview-open
  >
    {m.agent_approvals_app_preview_open()}
  </Button>
</section>
