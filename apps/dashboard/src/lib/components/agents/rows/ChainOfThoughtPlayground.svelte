<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ChainStoryBlock, HarnessStory } from "./chainOfThoughtStoryFixtures";
  import ActivityStoryProvider from "$lib/components/agents/activity/ActivityStoryProvider.svelte";
  import HarnessChainStory from "$lib/components/agents/harness/HarnessChainStory.svelte";
  import ChainSegmentItems from "./ChainSegmentItems.svelte";
  import ChainSegmentRow from "./ChainSegmentRow.svelte";
  import {
    CHAIN_BLOCKS,
    CODING_BLOCKS,
    chainStoryCatalogue,
    FULL_CHAIN_PARTS,
    HARNESS_STORIES,
    harnessStoryCatalogue,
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
    | "fullParts"
    | keyof typeof HARNESS_STORIES;

  interface SectionSpec {
    heading: string;
    blocks: ChainStoryBlock[];
    harness?: HarnessStory;
  }

  interface Props {
    section?: ChainOfThoughtSection;
  }

  const { section = "chain" }: Props = $props();

  const SECTIONS: Record<ChainOfThoughtSection, SectionSpec> = {
    reasoning: { heading: "Reasoning steps", blocks: REASONING_BLOCKS },
    todos: { heading: "Todo steps", blocks: TODO_BLOCKS },
    tools: { heading: "Tool steps", blocks: TOOL_BLOCKS },
    interactive: { heading: "Interactive steps", blocks: INTERACTIVE_BLOCKS },
    coding: { heading: "Coding steps and group rows", blocks: CODING_BLOCKS },
    chain: { heading: "Every row type in one chain", blocks: CHAIN_BLOCKS },
    fullParts: { heading: "Full parts without an item-detail scope", blocks: [] },
    claudeCode: {
      heading: "A Claude Code turn",
      blocks: [],
      harness: HARNESS_STORIES.claudeCode,
    },
    claudeSubagents: {
      heading: "A Claude Code turn with subagents",
      blocks: [],
      harness: HARNESS_STORIES.claudeSubagents,
    },
    codex: { heading: "A Codex turn", blocks: [], harness: HARNESS_STORIES.codex },
  };

  const FULL_PARTS_NOTE =
    "The post-view run card path: full parts, no item-detail scope, so every step renders from the part it was given.";

  const current = $derived(SECTIONS[section]);
  const catalogue = $derived(chainStoryCatalogue(current.blocks));
  const harness = $derived(
    current.harness === undefined ? undefined : harnessStoryCatalogue(current.harness),
  );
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

{#snippet page()}
  <SegmentRowStoryHost viewFor={harness?.viewFor ?? catalogue.viewFor}>
    <div class="mx-auto max-w-2xl px-5 sm:px-8">
      <h1 class="text-foreground mb-6 text-base font-medium">{current.heading}</h1>

      {#if harness}
        {@const { core, scenes } = harness}
        {#each scenes as scene (scene.title)}
          {#snippet harnessChain()}
            {#if scene.shape === "row"}
              <ChainSegmentRow {core} turn={scene.turn} row={scene.row} />
            {:else}
              <div class="pt-3">
                <HarnessChainStory
                  parts={scene.parts}
                  active={false}
                  tasks={scene.tasks}
                  toolTiming={scene.toolTiming}
                />
              </div>
            {/if}
          {/snippet}
          {@render card(scene.title, scene.note, harnessChain)}
        {/each}
      {:else if section === "fullParts"}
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
{/snippet}

{#key section}
  {#if harness}
    <ActivityStoryProvider tasks={harness.tasks}> {@render page()} </ActivityStoryProvider>
  {:else}
    {@render page()}
  {/if}
{/key}
