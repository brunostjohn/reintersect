<script lang="ts">
  import Play from "@lucide/svelte/icons/play";
  import { formatVideoTimestamp } from "@reintersect/effect/schema/videoMoments";
  import {
    parseAspectRatio,
    VIDEO_MAX_HEIGHT,
    VIDEO_MAX_WIDTH,
  } from "@reintersect/tiptap/isomorphic";
  import { attachmentThumbUrl } from "#svelte/nodes/image/pictureSources.ts";
  import { getVideoThumbnailUrl } from "#svelte/nodes/utils.ts";

  interface Props {
    id: string;
    title: string;
    size?: number | null;
    type?: string | null;
    durationMs?: number | null;
    aspectRatio?: string | null;
    posterSources?: readonly string[];
    variant?: "block" | "poster";
  }

  const {
    id,
    title,
    size = null,
    type = null,
    durationMs = null,
    aspectRatio = null,
    posterSources,
    variant = "block",
  }: Props = $props();

  const POSTER_SPACING_CLASS =
    "my-[var(--tiptap-paragraph-gap)] [[data-node-view-wrapper]:first-child>&]:mt-0";

  const ratio = $derived(parseAspectRatio(aspectRatio));
  const duration = $derived(durationMs === null ? null : formatVideoTimestamp(durationMs));
  const posters = $derived(
    posterSources ?? [attachmentThumbUrl({ fileUploadId: id }), getVideoThumbnailUrl(id)],
  );

  let failed = $state<{ id: string; count: number }>();

  const failedCount = $derived(failed?.id === id ? failed.count : 0);
  const posterSrc = $derived(posters[failedCount]);

  const onPosterError = () => {
    failed = { id, count: failedCount + 1 };
  };
</script>

<div
  data-type="video"
  data-id={id}
  data-title={title}
  data-size={size}
  data-mime-type={type}
  data-duration-ms={durationMs}
  data-aspect-ratio={aspectRatio}
  contenteditable="false"
  class={[
    "relative overflow-hidden rounded-xl border border-border/70 bg-muted",
    variant === "block" ? "mx-auto" : POSTER_SPACING_CLASS,
  ]}
  style:aspect-ratio={ratio}
  style:width="min(100%, calc(var(--video-max-h, {VIDEO_MAX_HEIGHT}px) * {ratio}))"
  style:max-width="var(--video-max-w, {VIDEO_MAX_WIDTH}px)"
>
  {#if posterSrc}
    <img
      src={posterSrc}
      alt=""
      loading="lazy"
      decoding="async"
      class="absolute inset-0 size-full object-cover"
      onerror={onPosterError}
    >
  {/if}

  <div class="absolute inset-0 flex items-center justify-center" aria-hidden="true">
    <span
      class="flex size-12 items-center justify-center rounded-full border border-card-foreground/15 bg-primary-foreground/75 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75"
    >
      <Play class="ml-0.5 size-5 fill-current" />
    </span>
  </div>

  <div
    class="absolute inset-x-0 bottom-0 flex min-w-0 flex-col items-start gap-0.5 bg-gradient-to-t from-background/80 to-transparent px-3 pb-2 pt-8 text-foreground"
  >
    <span class="w-full truncate text-[13px] font-medium leading-5">{title}</span>
    {#if duration}
      <span class="text-[11px] leading-4 tabular-nums text-muted-foreground">{duration}</span>
    {/if}
  </div>
</div>
