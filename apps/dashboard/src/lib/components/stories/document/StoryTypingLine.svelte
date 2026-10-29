<script lang="ts">
  import type { StoryGate } from "@reintersect/effect/schema";
  import { cn } from "@reintersect/ui";
  import StoryTypingGate from "./StoryTypingGate.svelte";
  import { storyTypingText } from "./typingContextLabel";

  interface Props {
    gate: StoryGate | null;
    visible: boolean;
    workspaceName: string;
  }

  const { gate, visible, workspaceName }: Props = $props();
</script>

<div
  class={cn(
    "sticky bottom-0 z-10 -mx-1 flex h-10 items-center border-t border-border/70 bg-background px-1 transition-opacity duration-150 motion-reduce:transition-none",
    visible ? "opacity-100" : "pointer-events-none opacity-0",
  )}
  aria-hidden={!visible}
  data-story-typing-context={gate === null ? "everyone" : "gated"}
>
  {#if gate === null}
    <p class="m-0 truncate text-xs leading-4 text-muted-foreground">
      {storyTypingText({ gated: false, gateLabel: undefined, workspaceName })}
    </p>
  {:else}
    <StoryTypingGate {gate} />
  {/if}
</div>
