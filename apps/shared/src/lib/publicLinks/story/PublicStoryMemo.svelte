<script lang="ts">
  import type { PublicStoryMemoWire } from "./types";
  import Mic from "@lucide/svelte/icons/mic";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { storyMemoTurns } from "./storyMemos";

  interface Props {
    memo: PublicStoryMemoWire;
    class?: string;
  }

  const { memo, class: className }: Props = $props();

  const turns = $derived(storyMemoTurns(memo));
</script>

{#if turns.length > 0}
  <figure
    class={cn("m-0 grid min-w-0 grid-cols-[2px_minmax(0,1fr)] gap-x-2.5", className)}
    data-testid="public-story-memo"
  >
    <div class="row-span-2 w-0.5 rounded-full bg-muted-foreground/35" aria-hidden="true"></div>
    <p
      class="col-start-2 m-0 flex h-4 min-w-0 items-center gap-1.5 text-xs leading-none text-muted-foreground"
    >
      <Mic class="size-3.5 shrink-0" aria-hidden="true" />
      <span class="truncate">{m.editor_voice_memo()}</span>
    </p>
    <blockquote
      class="col-start-2 m-0 mt-1 flex min-w-0 flex-col gap-1 text-[15px] leading-[1.5] text-foreground/85"
    >
      {#each turns as turn (turn.key)}
        <p
          class="m-0 min-w-0 [overflow-wrap:anywhere] [text-wrap:pretty]"
          data-testid="public-story-memo-turn"
        >
          <span class="me-1.5 font-medium text-foreground">{turn.speaker}</span>{turn.text}
        </p>
      {/each}
    </blockquote>
  </figure>
{/if}
