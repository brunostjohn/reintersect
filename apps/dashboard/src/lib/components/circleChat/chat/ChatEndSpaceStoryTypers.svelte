<script lang="ts">
  import type { Snippet } from "svelte";
  import { untrack } from "svelte";
  import { setStoryTypingContext } from "./storyComposerContexts";

  interface Props {
    cast: ReadonlyArray<string>;
    initial?: ReadonlyArray<string>;
    children: Snippet;
  }

  const { cast, initial = [], children }: Props = $props();

  const CONTROL_CLASS =
    "rounded-full border border-border/70 px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted";

  const typers = $state<string[]>([...untrack(() => initial)]);

  setStoryTypingContext(typers);

  const show = (next: ReadonlyArray<string>) => {
    typers.splice(0, typers.length, ...next);
  };
</script>

<div class="mb-3 flex flex-wrap items-center gap-2" data-chat-end-space-controls="">
  <button
    type="button"
    class={CONTROL_CLASS}
    data-chat-end-space-control="start"
    onclick={() => show(cast.slice(0, 1))}
  >
    Start typing
  </button>
  {#if cast.length > 1}
    <button
      type="button"
      class={CONTROL_CLASS}
      data-chat-end-space-control="all"
      onclick={() => show(cast)}
    >
      Everyone types
    </button>
  {/if}
  <button
    type="button"
    class={CONTROL_CLASS}
    data-chat-end-space-control="stop"
    onclick={() => show([])}
  >
    Stop typing
  </button>
</div>

{@render children()}
