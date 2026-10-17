<script lang="ts">
  import type { IntegrationManifestBlock } from "$lib/components/editor/adapters/integrationManifest";
  import { m } from "@reintersect/copy/messages";
  import { Select } from "@reintersect/ui";
  import { useAgentNoun } from "$lib/preferences";

  interface Props {
    blocks: ReadonlyArray<IntegrationManifestBlock>;
    active: IntegrationManifestBlock;
    onPick: (type: string) => void;
  }

  const { blocks, active, onPick }: Props = $props();

  const agentNoun = useAgentNoun();
</script>

<header class="flex min-w-0 flex-col gap-1">
  {#if blocks.length > 1}
    <Select.Root type="single" value={active.type} onValueChange={onPick}>
      <Select.Trigger
        aria-label={m.apps_playground_block_label()}
        class="-ms-2 h-8 w-auto max-w-full gap-1.5 self-start border-0 bg-transparent px-2 py-0 text-[15px] font-semibold shadow-none transition-colors hover:bg-muted/60 focus:ring-0 focus:ring-offset-0 focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-muted/60"
      >
        <span class="truncate">{active.title}</span>
      </Select.Trigger>
      <Select.Content class="min-w-64">
        {#each blocks as block (block.type)}
          <Select.Item value={block.type} label={block.title}>
            <span class="flex min-w-0 flex-col">
              <span class="[overflow-wrap:anywhere]">{block.title}</span>
              <code class="break-all font-mono text-xs text-muted-foreground">{block.type}</code>
            </span>
          </Select.Item>
        {/each}
      </Select.Content>
    </Select.Root>
  {:else}
    <h3
      class="flex min-h-8 items-center text-pretty text-[15px] font-semibold [overflow-wrap:anywhere]"
    >
      {active.title}
    </h3>
  {/if}
  <p class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-5 text-muted-foreground">
    <code class="break-all font-mono">{active.type}</code>
    <span aria-hidden="true">·</span>
    <span>
      {active.insertable
        ? m.apps_playground_block_insertable()
        : m.apps_playground_block_not_insertable({ agents: agentNoun.lowerPlural })}
    </span>
  </p>
  {#if active.description}
    <p class="max-w-prose text-pretty text-[13px] text-muted-foreground">{active.description}</p>
  {/if}
</header>
