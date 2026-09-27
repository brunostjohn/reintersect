<script lang="ts">
  import type { VideoCue } from "./types.ts";
  import { m } from "@reintersect/copy/messages";
  import { untrack } from "svelte";
  import { Virtualizer, type VirtualizerHandle } from "virtua/svelte";
  import { Button } from "#lib/components/ui/button/index.js";
  import { Skeleton } from "#lib/components/ui/skeleton/index.js";
  import { cn } from "#lib/utils.js";
  import VideoTranscriptRow from "./VideoTranscriptRow.svelte";

  interface Props {
    state: "loading" | "error" | "ready";
    cues: ReadonlyArray<VideoCue>;
    activeSeq: number | null;
    phone?: boolean;
    onSeek: (ms: number) => void;
    onQuote?: (cue: VideoCue) => void;
    onReplyHere?: (cue: VideoCue) => void;
    onRetry?: () => void;
  }

  const {
    state: phase,
    cues,
    activeSeq,
    phone = false,
    onSeek,
    onQuote,
    onReplyHere,
    onRetry,
  }: Props = $props();

  const USER_SCROLL_HOLD_MS = 3000;
  const SMOOTH_FOLLOW_VIEWPORTS = 2;
  const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
  const LOADING_LINE_WIDTHS = ["w-11/12", "w-4/5", "w-2/3"];

  let virtualizerInstance = $state<unknown>();
  let revealedSeq = $state<number | null>(null);
  let userScrolledAt = $state(Number.NEGATIVE_INFINITY);
  let following = $state(false);
  const virtualizer = $derived(virtualizerInstance as VirtualizerHandle | undefined);

  const activeIndex = $derived(
    activeSeq === null ? -1 : cues.findIndex((cue) => cue.seq === activeSeq),
  );

  const followActiveCue = (handle: VirtualizerHandle, index: number) => {
    const top = handle.getItemOffset(index);
    const scrollTop = handle.getScrollOffset();
    const viewport = handle.getViewportSize();
    const visible = top >= scrollTop && top + handle.getItemSize(index) <= scrollTop + viewport;

    if (visible || Date.now() - userScrolledAt < USER_SCROLL_HOLD_MS) return;

    const near = Math.abs(top - scrollTop) < viewport * SMOOTH_FOLLOW_VIEWPORTS;
    const reducedMotion = globalThis.matchMedia?.(REDUCED_MOTION).matches === true;

    following = true;
    handle.scrollToIndex(index, { align: "nearest", smooth: near && !reducedMotion });
  };

  $effect(() => {
    const handle = virtualizer;
    const index = activeIndex;

    if (handle === undefined || index < 0) return;

    untrack(() => followActiveCue(handle, index));
  });
</script>

{#if phase === "loading"}
  <div class="flex flex-col gap-2.5 px-2 py-2" role="status">
    <span class="sr-only">{m.video_transcript_loading()}</span>
    {#each LOADING_LINE_WIDTHS as width (width)}
      <Skeleton class={cn("h-3.5", width)} />
    {/each}
  </div>
{:else if phase === "error"}
  <div class="flex items-center gap-2 px-2 py-1">
    <p class="text-[13px] text-muted-foreground">{m.video_transcript_unavailable()}</p>
    {#if onRetry}
      <Button
        variant="ghost"
        size="sm"
        class={cn("px-2 text-[13px]", phone ? "h-11" : "h-7")}
        onclick={onRetry}
      >
        {m.common_actions_retry()}
      </Button>
    {/if}
  </div>
{:else if cues.length === 0}
  <p class="px-2 py-1.5 text-[13px] text-muted-foreground">{m.video_transcript_empty()}</p>
{:else}
  <section
    class="max-h-[min(20rem,40dvh)] overflow-y-auto overscroll-contain [scrollbar-gutter:stable]"
    aria-label={m.video_transcript_label()}
  >
    <Virtualizer
      bind:this={virtualizerInstance}
      data={cues}
      getKey={(cue: VideoCue) => cue.seq}
      onscroll={() => {
        if (!following) userScrolledAt = Date.now();
      }}
      onscrollend={() => {
        following = false;
      }}
    >
      {#snippet children(cue: VideoCue)}
        <VideoTranscriptRow
          {cue}
          {phone}
          {onSeek}
          {onQuote}
          {onReplyHere}
          active={cue.seq === activeSeq}
          revealed={revealedSeq === cue.seq}
          onReveal={(seq) => {
            revealedSeq = seq;
          }}
        />
      {/snippet}
    </Virtualizer>
  </section>
{/if}
