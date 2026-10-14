<script lang="ts">
  import type { Snippet } from "svelte";
  import type { VideoPhase, VideoTokens } from "./types.ts";
  import type { VideoController } from "./videoController.svelte.ts";
  import { onMount } from "svelte";
  import { loadMediaElements, mediaElementsLoaded } from "./loadMediaElements.ts";
  import VideoMedia from "./VideoMedia.svelte";
  import VideoStatusPoster, { posterBackdrop } from "./VideoStatusPoster.svelte";

  interface Props {
    title: string;
    aspectRatio: number;
    durationMs?: number | null;
    phase: VideoPhase;
    playbackId?: string | null;
    tokens?: VideoTokens | null;
    src?: string | null;
    posterUrl?: string | null;
    blurhash?: string | null;
    startAtMs?: number;
    controller: VideoController;
    phone?: boolean;
    canRemove?: boolean;
    deferMedia?: boolean;
    onRemove?: () => void;
    overlay?: Snippet;
    markers?: Snippet;
    frame?: Snippet;
    below?: Snippet;
  }

  const {
    title,
    aspectRatio,
    phase,
    playbackId = null,
    tokens = null,
    src = null,
    posterUrl = null,
    blurhash = null,
    startAtMs,
    controller,
    phone = false,
    canRemove = false,
    deferMedia = false,
    onRemove,
    overlay,
    markers,
    frame,
    below,
  }: Props = $props();

  let elements = $state<"loading" | "loaded" | "failed">(
    mediaElementsLoaded() ? "loaded" : "loading",
  );

  const source = $derived.by(() => {
    if (phase !== "ready") return null;
    if (src) return { kind: "file", src } as const;
    if (playbackId && tokens) return { kind: "mux", playbackId, tokens } as const;

    return null;
  });

  onMount(() => {
    if (elements === "loaded") return;

    void loadMediaElements().then(
      () => {
        elements = "loaded";
      },
      () => {
        elements = "failed";
      },
    );
  });
</script>

<div
  class="mx-auto flex w-full flex-col gap-2"
  style:--ar={aspectRatio}
  style:width="min(100%, calc(var(--video-max-h, 540px) * var(--ar)))"
  style:max-width="var(--video-max-w, 720px)"
>
  <div
    class="relative w-full overflow-hidden rounded-xl border border-border/70 bg-muted"
    style:aspect-ratio="var(--ar)"
  >
    {#if phase === "ready" && elements !== "failed"}
      {#if source && elements === "loaded" && !deferMedia}
        <VideoMedia
          {source}
          {posterUrl}
          {startAtMs}
          {controller}
          {phone}
          {overlay}
          {markers}
          {frame}
        />
      {:else}
        {@render posterBackdrop({ url: posterUrl, blurhash, title })}
      {/if}
    {:else}
      <VideoStatusPoster
        phase={phase === "ready" ? "unavailable" : phase}
        {title}
        {posterUrl}
        {blurhash}
        {canRemove}
        {onRemove}
      />
    {/if}
  </div>
  {@render below?.()}
</div>
