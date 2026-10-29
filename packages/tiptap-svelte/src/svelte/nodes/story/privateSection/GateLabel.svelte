<script lang="ts">
  import type { StoryGate } from "@reintersect/effect/schema";
  import type { StoryGateLabel } from "#svelte/nodes/story/types.ts";
  import * as Popover from "@reintersect/ui/components/Popover";
  import * as Tooltip from "@reintersect/ui/components/Tooltip";
  import { COMPACT_MENU_CONTENT_CLASS } from "@reintersect/ui/menuAppearance";
  import { cn } from "@reintersect/ui/utils";
  import { useContentMutations } from "#svelte/adapters/contentMutations.ts";
  import { hasQueryData, settledQuery } from "#svelte/adapters/reactiveQuery.ts";
  import { useStoryEditorAdapter } from "#svelte/nodes/story/adapter.ts";
  import { storyGateChipText, storyGateTooltipText } from "#svelte/nodes/story/gateCopy.ts";
  import { STORY_GATE_TOOLTIP_CLASS } from "#svelte/nodes/story/visual.ts";
  import { useRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import GateAudience from "./GateAudience.svelte";
  import GateChip from "./GateChip.svelte";

  interface Props {
    gate: StoryGate;
    blockId: string | null;
  }

  const { gate, blockId }: Props = $props();

  const adapter = useStoryEditorAdapter();
  const interactive = useRichContentInteractive();
  const mutations = useContentMutations();
  const query = adapter?.useGateLabel(() => gate) ?? settledQuery<StoryGateLabel>();

  let open = $state(false);

  const gateLabel = $derived(hasQueryData(query) ? query.current : undefined);
  const text = $derived(query.status === "loading" ? undefined : storyGateChipText(gateLabel));
  const tooltip = $derived(storyGateTooltipText(gateLabel));
  const widenTarget = $derived(
    adapter?.widenGate && blockId !== null && mutations.enabled
      ? { gate, blockIds: [blockId], ranges: [] }
      : undefined,
  );

  const widen = () => {
    if (!widenTarget) return;

    open = false;
    adapter?.widenGate?.(widenTarget);
  };
</script>

{#if interactive.current}
  <Popover.Root bind:open>
    <Tooltip.Root ignoreNonKeyboardFocus>
      <Tooltip.Trigger>
        {#snippet child({ props: tooltipProps })}
          <Popover.Trigger {...tooltipProps}>
            {#snippet child({ props })}
              <GateChip {text} triggerProps={props} />
            {/snippet}
          </Popover.Trigger>
        {/snippet}
      </Tooltip.Trigger>
      <Tooltip.Content side="top" class={STORY_GATE_TOOLTIP_CLASS}>{tooltip}</Tooltip.Content>
    </Tooltip.Root>
    <Popover.Content
      align="start"
      sideOffset={6}
      class={cn(COMPACT_MENU_CONTENT_CLASS, "w-64 max-w-[calc(100vw-2rem)] p-1")}
    >
      <GateAudience {query} onWiden={widenTarget ? widen : undefined} />
    </Popover.Content>
  </Popover.Root>
{:else}
  <GateChip {text} />
{/if}
