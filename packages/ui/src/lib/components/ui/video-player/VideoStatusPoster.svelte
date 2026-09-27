<script lang="ts" module>
  import { BlurhashCanvas } from "#lib/components/ui/blurhash/index.js";

  interface PosterBackdrop {
    url: string | null;
    blurhash: string | null;
    title: string;
  }

  export { posterBackdrop };
</script>

<script lang="ts">
  import type { VideoPhase } from "./types.ts";
  import { m } from "@reintersect/copy/messages";
  import { Shimmer } from "#lib/components/ai-elements/shimmer/index.js";
  import { Button } from "#lib/components/ui/button/index.js";

  interface Props {
    phase: Exclude<VideoPhase, "ready">;
    title: string;
    posterUrl?: string | null;
    blurhash?: string | null;
    canRemove?: boolean;
    onRemove?: () => void;
  }

  const {
    phase,
    title,
    posterUrl = null,
    blurhash = null,
    canRemove = false,
    onRemove,
  }: Props = $props();

  const WORKING_LABELS = {
    pending: m.video_status_uploading(),
    uploading: m.video_status_uploading(),
    preparing: m.video_status_processing(),
  } as const;

  const SETTLED_LABELS = {
    errored: m.video_status_errored(),
    unavailable: m.video_status_unavailable(),
  } as const;

  const overPoster = $derived(Boolean(posterUrl || blurhash));
</script>

{#snippet posterBackdrop(poster: PosterBackdrop)}
  {#if poster.url}
    <img src={poster.url} alt={poster.title} class="absolute inset-0 size-full object-cover">
  {:else if poster.blurhash}
    <BlurhashCanvas
      hash={poster.blurhash}
      show
      width={32}
      height={32}
      class="absolute inset-0 size-full"
    />
  {/if}
{/snippet}

<div class="absolute inset-0" role="status">
  {@render posterBackdrop({ url: posterUrl, blurhash, title })}
  <div
    class={[
      "absolute inset-0 flex flex-col items-center justify-center gap-2 px-4 text-center text-[13px] leading-5",
      overPoster ? "bg-background/70 text-foreground" : "text-muted-foreground",
    ]}
  >
    {#if phase === "errored" || phase === "unavailable"}
      <span>{SETTLED_LABELS[phase]}</span>
    {:else}
      <Shimmer as="span">{WORKING_LABELS[phase]}</Shimmer>
    {/if}
    {#if phase === "errored" && canRemove && onRemove}
      <Button variant="ghost" size="sm" class="h-8 text-[13px]" onclick={onRemove}>
        {m.common_actions_remove()}
      </Button>
    {/if}
  </div>
</div>
