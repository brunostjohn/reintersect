<script lang="ts">
  import type { IntegrationManifestBlock } from "$lib/components/editor/adapters/integrationManifest";
  import Blocks from "@lucide/svelte/icons/blocks";
  import { m } from "@reintersect/copy/messages";
  import DevBlock from "./DevBlock.svelte";
  import DevBlockHeader from "./DevBlockHeader.svelte";

  interface Props {
    appId: string;
    installId: string;
    blocks: ReadonlyArray<IntegrationManifestBlock>;
  }

  const { appId, installId, blocks }: Props = $props();

  const headingId = $props.id();

  let picked = $state<string>();

  const active = $derived(blocks.find((block) => block.type === picked) ?? blocks[0]);

  const pick = (type: string) => {
    picked = type;
  };

  const blockKey = ({ type, props }: IntegrationManifestBlock) =>
    `${type}:${JSON.stringify(props)}`;
</script>

<section class="flex min-w-0 flex-col gap-5" aria-labelledby={headingId}>
  <h2 id={headingId} class="sr-only">{m.apps_playground_blocks_heading()}</h2>
  {#if active}
    <DevBlockHeader {blocks} {active} onPick={pick} />
    {#each blocks as block (blockKey(block))}
      <div class="min-w-0" hidden={block.type !== active.type}>
        <DevBlock {appId} {installId} {block} />
      </div>
    {/each}
  {:else}
    <div
      class="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border px-4 py-12 text-center"
    >
      <Blocks class="size-5 text-muted-foreground" aria-hidden="true" />
      <p class="text-sm font-medium">{m.apps_playground_blocks_empty()}</p>
      <p class="max-w-sm text-pretty text-[13px] text-muted-foreground">
        {m.apps_playground_blocks_empty_body()}
      </p>
    </div>
  {/if}
</section>
