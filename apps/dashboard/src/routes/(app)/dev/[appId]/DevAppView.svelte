<script lang="ts">
  import type { IntegrationManifest } from "$lib/components/editor/adapters/integrationManifest";
  import type { PlaygroundTab } from "./playgroundTabs";
  import type { PlaygroundCurrentVersion, PlaygroundVersionOption } from "./playgroundVersions";
  import { m } from "@reintersect/copy/messages";
  import { Tabs } from "@reintersect/ui";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { AppLogo } from "$lib/components/apps";
  import DevBlocks from "./DevBlocks.svelte";
  import DevReferences from "./DevReferences.svelte";
  import DevVersionSwitch from "./DevVersionSwitch.svelte";
  import { playgroundTabOf, withPlaygroundTab } from "./playgroundTabs";

  interface PlaygroundApp {
    readonly id: string;
    readonly name: string;
    readonly iconAssetId?: string | null;
    readonly iconTransformedAt?: number | null;
  }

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

  let chosen = $state<PlaygroundTab>();

  const hasReferences = $derived(manifest.references.length > 0);
  const tabbed = $derived(manifest.blocks.length > 0 && hasReferences);
  const tab = $derived(chosen ?? linkedTab ?? "blocks");

  const iconAssetId = $derived(manifest.icon ?? app.iconAssetId);
  const iconTransformedAt = $derived(
    iconAssetId === app.iconAssetId ? app.iconTransformedAt : null,
  );

  const choose = (value: string) => {
    const next = playgroundTabOf(value);

    if (next === undefined || next === tab) return;

    chosen = next;
    void goto(withPlaygroundTab(page.url, next), {
      replaceState: true,
      noScroll: true,
      keepFocus: true,
    });
  };
</script>

{#snippet blocks()}
  <DevBlocks appId={app.id} {installId} blocks={manifest.blocks} />
{/snippet}

{#snippet references()}
  <DevReferences {installId} references={manifest.references} />
{/snippet}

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

  {#if tabbed}
    <Tabs.Root bind:value={() => tab, choose} class="flex min-w-0 flex-col gap-6">
      <Tabs.List aria-label={m.apps_playground_sections_label()} class="h-9 w-fit p-1">
        <Tabs.Trigger value="blocks" class="h-7 px-3 py-0">
          {m.apps_playground_blocks_heading()}
        </Tabs.Trigger>
        <Tabs.Trigger value="references" class="h-7 px-3 py-0">
          {m.apps_playground_references_heading()}
        </Tabs.Trigger>
      </Tabs.List>
      <Tabs.Content value="blocks" class="mt-0 min-w-0 rounded-md data-[state=inactive]:hidden">
        {@render blocks()}
      </Tabs.Content>
      <Tabs.Content value="references" class="mt-0 min-w-0 rounded-md data-[state=inactive]:hidden">
        {@render references()}
      </Tabs.Content>
    </Tabs.Root>
  {:else if hasReferences}
    {@render references()}
  {:else}
    {@render blocks()}
  {/if}
</div>
