<script lang="ts">
  import type { VideoSurfaceKind } from "#svelte/nodes/video/types.ts";
  import { useVideoAdapter } from "#svelte/nodes/video/adapter.ts";
  import { useVideoPresentation } from "#svelte/nodes/video/presentation.ts";
  import { useRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import StaticVideo from "./StaticVideo.svelte";
  import VideoAssetPlayer from "./VideoAssetPlayer.svelte";

  interface Props {
    id: string;
    title: string;
    size?: number | null;
    type?: string | null;
    durationMs?: number | null;
    aspectRatio?: string | null;
    surface?: VideoSurfaceKind;
  }

  const {
    id,
    title,
    size = null,
    type = null,
    durationMs = null,
    aspectRatio = null,
    surface,
  }: Props = $props();

  const interactive = useRichContentInteractive();
  const presentation = useVideoPresentation();
  const adapter = useVideoAdapter();
</script>

{#if adapter && interactive.current && presentation.current === "player"}
  <VideoAssetPlayer fileUploadId={id} {title} {size} {type} {durationMs} {aspectRatio} {surface} />
{:else}
  <StaticVideo
    {id}
    {title}
    {size}
    {type}
    {durationMs}
    {aspectRatio}
    variant={presentation.current === "poster" ? "poster" : "block"}
  />
{/if}
