<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ChainStoryBlock } from "./chainOfThoughtStoryFixtures";
  import ChainSegmentItems from "./ChainSegmentItems.svelte";
  import ChainSegmentRow from "./ChainSegmentRow.svelte";
  import {
    CHAIN_BLOCKS,
    CODING_BLOCKS,
    chainStoryCatalogue,
    FULL_CHAIN_PARTS,
    INTERACTIVE_BLOCKS,
    REASONING_BLOCKS,
    TODO_BLOCKS,
    TOOL_BLOCKS,
  } from "./chainOfThoughtStoryFixtures";
  import SegmentRowStoryHost from "./SegmentRowStoryHost.svelte";
  import { STORY_CONVERSATION_ID, storyCore } from "./segmentRowStoryFixtures";

  type ChainOfThoughtSection =
    | "reasoning"
    | "todos"
    | "tools"
    | "interactive"
    | "coding"
    | "chain"
    | "fullParts";

  interface Props {
    section?: ChainOfThoughtSection;
  }

  const { section = "chain" }: Props = $props();

  const SECTIONS = {
    reasoning: { heading: "Reasoning steps", blocks: REASONING_BLOCKS },
    todos: { heading: "Todo steps", blocks: TODO_BLOCKS },
    tools: { heading: "Tool steps", blocks: TOOL_BLOCKS },
    interactive: { heading: "Interactive steps", blocks: INTERACTIVE_BLOCKS },
    coding: { heading: "Coding steps and group rows", blocks: CODING_BLOCKS },
    chain: { heading: "Every row type in one chain", blocks: CHAIN_BLOCKS },
    fullParts: { heading: "Full parts without an item-detail scope", blocks: [] },
  } satisfies Record<ChainOfThoughtSection, { heading: string; blocks: ChainStoryBlock[] }>;

  const FULL_PARTS_NOTE =
    "The post-view run card path: full parts, no item-detail scope, so every step renders from the part it was given.";

  const current = $derived(SECTIONS[section]);
  const catalogue = $derived(chainStoryCatalogue(current.blocks));
  const fullItems = FULL_CHAIN_PARTS.map((part, partIndex) => ({ part, partIndex }));
</script>

{#snippet card(title: string, note: string, body: Snippet)}
  <section class="mb-8">
    <h2 class="text-foreground text-xs font-medium tracking-wide uppercase">{title}</h2>
    <p class="text-muted-foreground mt-1 mb-3 text-xs leading-5">{note}</p>
    <div class="border-border/70 bg-background rounded-lg border px-4 py-3">
      {@render body()}
    </div>
  </section>
{/snippet}

{#key section}
  <SegmentRowStoryHost viewFor={catalogue.viewFor}>
    <div class="mx-auto max-w-2xl px-5 sm:px-8">
      <h1 class="text-foreground mb-6 text-base font-medium">{current.heading}</h1>

      {#if section === "fullParts"}
        {#snippet fullChain()}
          <div class="pt-3">
            <ChainSegmentItems
              items={fullItems}
              chainActive={false}
              open
              nowMs={Date.now()}
              conversationId={STORY_CONVERSATION_ID}
            />
          </div>
        {/snippet}
        {@render card("Full parts", FULL_PARTS_NOTE, fullChain)}
      {:else}
        {#each catalogue.scenes as scene (scene.title)}
          {#snippet chain()}
            <ChainSegmentRow core={storyCore} turn={scene.turn} row={scene.row} />
          {/snippet}
          {@render card(scene.title, scene.note, chain)}
        {/each}
      {/if}
    </div>
  </SegmentRowStoryHost>
{/key}
