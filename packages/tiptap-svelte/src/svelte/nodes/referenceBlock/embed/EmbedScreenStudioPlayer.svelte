<script lang="ts">
  import { IsPhone } from "@reintersect/ui/isMobile";
  import { VideoController, VideoSurface } from "@reintersect/ui/video-player";
  import { EMBED_PORTRAIT_MAX_HEIGHT } from "./frame";

  interface Props {
    src: string;
    posterUrl: string | null;
    title: string;
    aspectRatio: number;
    onready?: () => void;
    onfailed?: () => void;
  }

  const { src, posterUrl, title, aspectRatio, onready, onfailed }: Props = $props();

  const viewport = new IsPhone();
  const controller = new VideoController();

  controller.seekTo(0, { play: true });

  $effect(() => {
    if (controller.ready) onready?.();
  });

  $effect(() => {
    const { media } = controller;
    if (!media) return;

    const fail = () => onfailed?.();
    media.addEventListener("error", fail);

    return () => media.removeEventListener("error", fail);
  });
</script>

<div
  class="absolute inset-0 [&>div>div]:rounded-none [&>div>div]:border-0"
  style:--video-max-w="none"
  style:--video-max-h="{EMBED_PORTRAIT_MAX_HEIGHT}px"
  data-embed-player="screenStudio"
>
  <VideoSurface
    {title}
    {controller}
    {src}
    {posterUrl}
    {aspectRatio}
    phase="ready"
    phone={viewport.current}
  />
</div>
