<script lang="ts">
  import type { IntegrationManifest } from "$lib/components/editor/adapters/integrationManifest";
  import type { PlaygroundTab } from "./playgroundTabs";
  import { m } from "@reintersect/copy/messages";
  import { Tabs } from "@reintersect/ui";
  import DevBlocks from "./DevBlocks.svelte";
  import DevReferences from "./DevReferences.svelte";
  import { playgroundTabOf } from "./playgroundTabs";

  interface Props {
    appId: string;
    installId: string;
    manifest: IntegrationManifest;
    linkedTab?: PlaygroundTab;
    onTabChange?: (tab: PlaygroundTab) => void;
  }

  const { appId, installId, manifest, linkedTab, onTabChange }: Props = $props();

  let chosen = $state<PlaygroundTab>();

  const hasReferences = $derived(manifest.references.length > 0);
  const tabbed = $derived(manifest.blocks.length > 0 && hasReferences);
  const tab = $derived(chosen ?? linkedTab ?? "blocks");

  const choose = (value: string) => {
    const next = playgroundTabOf(value);

    if (next === undefined || next === tab) return;

    chosen = next;
    onTabChange?.(next);
  };
</script>

{#snippet blocks()}
  <DevBlocks {appId} {installId} blocks={manifest.blocks} />
{/snippet}

{#snippet references()}
  <DevReferences {installId} references={manifest.references} />
{/snippet}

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
