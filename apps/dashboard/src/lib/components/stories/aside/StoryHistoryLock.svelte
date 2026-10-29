<script lang="ts">
  import type { StoryGate } from "@reintersect/effect/schema";
  import Lock from "@lucide/svelte/icons/lock";
  import { useStoryEditorAdapter } from "@reintersect/tiptap-svelte";
  import { cn, Tooltip } from "@reintersect/ui";
  import { storyHistoryGateText } from "./storyHistoryGate";

  interface Props {
    gate: StoryGate;
    class?: string;
  }

  const { gate, class: className }: Props = $props();

  const label = useStoryEditorAdapter()?.useGateLabel(() => gate);

  const text = $derived(storyHistoryGateText(label?.current));
</script>

<Tooltip.Root delayDuration={400}>
  <Tooltip.Trigger>
    {#snippet child({ props })}
      <button
        {...props}
        type="button"
        class={cn(
          "inline-flex size-3.5 items-center justify-center rounded-sm text-muted-foreground/70 transition-colors hover:text-muted-foreground focus-visible:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          className,
        )}
        aria-label={text}
        data-story-history-lock={gate}
      >
        <Lock class="size-3" aria-hidden="true" />
      </button>
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content side="top" class="max-w-64 text-xs">{text}</Tooltip.Content>
</Tooltip.Root>
