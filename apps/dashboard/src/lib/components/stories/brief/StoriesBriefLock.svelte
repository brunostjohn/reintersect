<script lang="ts">
  import type { StoryGate } from "@reintersect/effect/schema";
  import Lock from "@lucide/svelte/icons/lock";
  import { m } from "@reintersect/copy/messages";
  import { cn, Tooltip } from "@reintersect/ui";
  import StoriesBriefGateText from "./StoriesBriefGateText.svelte";

  interface Props {
    gates: ReadonlyArray<StoryGate>;
    class?: string;
  }

  const LOCK_CLASS =
    "inline-flex size-3.5 shrink-0 items-center justify-center rounded-sm text-muted-foreground/70 transition-colors hover:text-muted-foreground focus-visible:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=delayed-open]:text-muted-foreground data-[state=instant-open]:text-muted-foreground";

  const { gates, class: className }: Props = $props();
</script>

{#snippet audience()}
  {#each gates as gate (gate)}
    <StoriesBriefGateText {gate} />{" "}
  {:else}
    <span class="block">{m.editor_stories_gate_tooltip_private()}</span>
  {/each}
{/snippet}

<Tooltip.Root delayDuration={400}>
  <Tooltip.Trigger>
    {#snippet child({ props })}
      <button {...props} type="button" class={cn(LOCK_CLASS, className)} data-brief-lock="">
        <Lock class="size-3" aria-hidden="true" />
        <span class="sr-only">{@render audience()}</span>
      </button>
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content side="top" class="flex max-w-64 flex-col gap-0.5 text-xs">
    {@render audience()}
  </Tooltip.Content>
</Tooltip.Root>
