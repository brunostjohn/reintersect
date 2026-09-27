<script lang="ts">
  import type { VideoMarker, VideoReactionEmojiResolver } from "./types.ts";
  import { m } from "@reintersect/copy/messages";
  import { formatVideoTimestamp } from "@reintersect/effect/schema/videoMoments";
  import { untrack } from "svelte";
  import VideoReactionBursts from "./VideoReactionBursts.svelte";

  interface Props {
    markers: ReadonlyArray<VideoMarker>;
    durationMs: number;
    startAtMs?: number;
    autoplay?: boolean;
    resolveEmoji?: VideoReactionEmojiResolver;
    fireEmojis?: ReadonlyArray<string>;
  }

  const {
    markers,
    durationMs,
    startAtMs = 0,
    autoplay = false,
    resolveEmoji,
    fireEmojis = [],
  }: Props = $props();

  let currentTimeMs = $state(untrack(() => startAtMs));
  let playing = $state(untrack(() => autoplay));
  let bursts = $state<VideoReactionBursts | undefined>();

  $effect(() => {
    if (!playing) return;

    const origin = { frameAt: performance.now() };
    const tick = (now: number) => {
      const elapsed = now - origin.frameAt;

      origin.frameAt = now;
      currentTimeMs = (currentTimeMs + elapsed) % durationMs;
      handle.id = requestAnimationFrame(tick);
    };
    const handle = { id: requestAnimationFrame(tick) };

    return () => cancelAnimationFrame(handle.id);
  });

  const togglePlaying = () => {
    playing = !playing;
  };

  const seek = (event: Event & { currentTarget: HTMLInputElement }) => {
    currentTimeMs = event.currentTarget.valueAsNumber;
  };
</script>

<div class="flex w-[640px] max-w-full flex-col gap-3 bg-background p-4">
  <div
    class="relative h-[360px] w-full overflow-hidden rounded-xl border border-border/70 bg-zinc-900 bg-[radial-gradient(ellipse_at_30%_20%,rgba(255,255,255,0.08),transparent_60%)] [--video-chrome-height:52px]"
  >
    <VideoReactionBursts bind:this={bursts} {markers} {currentTimeMs} {playing} {resolveEmoji} />
  </div>
  {#if fireEmojis.length > 0}
    <div class="flex items-center gap-2">
      {#each fireEmojis as emoji (emoji)}
        <button
          type="button"
          class="size-9 rounded-md border border-border/70 text-lg transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={m.video_pause_overlay_react_with({ emoji })}
          onclick={() => bursts?.fire({ kind: "unicode", value: emoji })}
        >
          {emoji}
        </button>
      {/each}
    </div>
  {/if}
  <div class="flex items-center gap-3 text-[13px]">
    <button
      type="button"
      class="h-8 rounded-md border border-border/70 px-3 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      onclick={togglePlaying}
    >
      {playing ? m.video_controls_pause() : m.video_controls_play()}
    </button>
    <input
      type="range"
      class="flex-1"
      min="0"
      max={durationMs}
      step="100"
      value={currentTimeMs}
      oninput={seek}
    >
    <span class="tabular-nums text-muted-foreground">{formatVideoTimestamp(currentTimeMs)}</span>
  </div>
</div>
