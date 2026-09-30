<script lang="ts">
  import type { VideoTokens } from "./types.ts";
  import * as Tooltip from "#lib/components/ui/tooltip/index.js";
  import VideoSurface from "./VideoSurface.svelte";
  import { VideoController } from "./videoController.svelte.ts";

  interface Props {
    src?: string | null;
    playbackId?: string | null;
    tokens?: VideoTokens | null;
    startAtMs?: number;
  }

  const { src, playbackId, tokens, startAtMs }: Props = $props();

  const controller = new VideoController();
</script>

<Tooltip.Provider>
  <VideoSurface
    title="Walkthrough"
    aspectRatio={16 / 9}
    phase="ready"
    {src}
    {playbackId}
    {tokens}
    {startAtMs}
    {controller}
  />
</Tooltip.Provider>
