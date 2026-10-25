<script lang="ts">
  import type { Snippet } from "svelte";
  import { EASE_OUT, lerp } from "$lib/components/replica/base/motion";

  interface Props {
    text: string;
    meta: string;
    progress: number;
    leave?: number;
    actionTarget?: string;
    glyph: Snippet;
    action?: Snippet;
  }

  const { text, meta, progress, leave = 0, actionTarget, glyph, action }: Props = $props();

  const shown = $derived(EASE_OUT(progress));
  const gone = $derived(EASE_OUT(leave));
  const opacity = $derived(shown * (1 - gone));
</script>

<div class="flex w-full min-w-0 justify-center @container">
  <div
    class="pointer-events-auto flex min-w-0 max-w-xl flex-col rounded-[14px] border border-card-foreground/15 bg-primary-foreground/85 text-[13px] leading-snug text-primary shadow-sm backdrop-blur-lg @xl:flex-row"
    style:opacity={opacity < 1 ? opacity : undefined}
    style:transform={shown < 1 ? `translateY(${lerp([6, 0], shown)}px)` : undefined}
  >
    <div
      class={[
        "flex min-h-7 min-w-0 items-start gap-1.5 px-2.5 py-[calc((1.75rem_-_1lh)/2)] text-left",
        action ? "rounded-t-[13px] @xl:rounded-none @xl:rounded-l-[13px]" : "rounded-[13px]",
      ]}
    >
      <span class="flex h-[1lh] shrink-0 items-center">{@render glyph()}</span>
      <span class="min-w-0 [text-wrap:balance]">
        {text}&ensp;<span class="whitespace-nowrap text-muted-foreground tabular-nums">{meta}</span>
      </span>
    </div>

    {#if action}
      <div
        class="flex shrink-0 border-t border-card-foreground/10 @xl:border-l @xl:border-t-0"
        data-demo={actionTarget}
      >
        {@render action()}
      </div>
    {/if}
  </div>
</div>
