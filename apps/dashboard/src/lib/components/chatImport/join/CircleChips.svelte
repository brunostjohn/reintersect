<script lang="ts">
  import type { DiscordJoinCircle } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { Array } from "effect";

  interface Props {
    circles: ReadonlyArray<DiscordJoinCircle>;
  }

  const { circles }: Props = $props();

  const VISIBLE_CIRCLES = 12;
  const STAGGER_MS = 35;
  const FIRST_CHIP_DELAY_MS = 160;

  const visible = $derived(Array.take(circles, VISIBLE_CIRCLES));
  const hidden = $derived(circles.length - visible.length);

  const chipDelay = (index: number) =>
    `animation-delay: ${FIRST_CHIP_DELAY_MS + Math.min(index, VISIBLE_CIRCLES) * STAGGER_MS}ms`;
</script>

<ul class="flex flex-wrap justify-center gap-1.5" aria-label={m.chat_import_join_circles_label()}>
  {#each visible as circle, index (`${index}:${circle.name}`)}
    <li
      class="inline-flex h-7 min-w-0 max-w-full items-center gap-1.5 rounded-md border border-border/70 bg-muted/50 px-2 text-[13px] animate-in fade-in-0 slide-in-from-bottom-1 fill-mode-both duration-500 ease-out motion-reduce:animate-none"
      style={chipDelay(index)}
    >
      <span aria-hidden="true">{circle.emoji}</span>
      <span class="min-w-0 truncate">{circle.name}</span>
    </li>
  {/each}
  {#if hidden > 0}
    <li
      class="inline-flex h-7 items-center px-1.5 text-[13px] tabular-nums text-muted-foreground animate-in fade-in-0 fill-mode-both duration-500 ease-out motion-reduce:animate-none"
      style={chipDelay(visible.length)}
    >
      {m.chat_import_join_more_circles({ count: hidden })}
    </li>
  {/if}
</ul>
