<script lang="ts">
  import type { IntegrationManifest } from "$lib/components/editor/adapters/integrationManifest";
  import type { PlaygroundApp } from "./playgroundData.svelte";
  import type { PlaygroundTab } from "./playgroundTabs";
  import type { PlaygroundCurrentVersion, PlaygroundVersionOption } from "./playgroundVersions";
  import { m } from "@reintersect/copy/messages";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { AppLogo } from "$lib/components/apps";
  import DevSurfaces from "./DevSurfaces.svelte";
  import DevVersionSwitch from "./DevVersionSwitch.svelte";
  import { withPlaygroundTab } from "./playgroundTabs";

  interface Props {
    app: PlaygroundApp;
    installId: string;
    version: PlaygroundCurrentVersion;
    versions: readonly PlaygroundVersionOption[];
    linkedVersionId?: string;
    linkedTab?: PlaygroundTab;
    manifest: IntegrationManifest;
  }

  const { app, installId, version, versions, linkedVersionId, linkedTab, manifest }: Props =
    $props();

  const iconAssetId = $derived(manifest.icon ?? app.iconAssetId);
  const iconTransformedAt = $derived(
    iconAssetId === app.iconAssetId ? app.iconTransformedAt : null,
  );

  const keepTabInUrl = (next: PlaygroundTab) => {
    void goto(withPlaygroundTab(page.url, next), {
      replaceState: true,
      noScroll: true,
      keepFocus: true,
    });
  };
</script>

<div class="@container/playground flex min-w-0 flex-col gap-6">
  <DevVersionSwitch {installId} current={version} {versions} {linkedVersionId}>
    <div class="flex min-w-0 items-center gap-3">
      <AppLogo appId={app.id} name={app.name} {iconAssetId} {iconTransformedAt} size="header" />
      <h1
        class="min-w-0 text-balance text-xl font-semibold tracking-tight [overflow-wrap:anywhere]"
      >
        {m.apps_playground_page_title({ app: app.name })}
      </h1>
    </div>
  </DevVersionSwitch>

  <DevSurfaces appId={app.id} {installId} {manifest} {linkedTab} onTabChange={keepTabInUrl} />
</div>
