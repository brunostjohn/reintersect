<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import VideoOff from "@lucide/svelte/icons/video-off";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    stream: MediaStream | null;
    mirrored?: boolean;
    class?: string;
  }

  const { stream, mirrored = true, class: className }: Props = $props();

  const hasVideo = $derived((stream?.getVideoTracks().length ?? 0) > 0);

  const attachStream =
    (source: MediaStream): Attachment<HTMLVideoElement> =>
    (element) => {
      element.srcObject = source;

      return () => {
        element.srcObject = null;
      };
    };
</script>

<div
  class={cn("relative flex items-center justify-center overflow-hidden", className)}
  data-join-key="local"
  data-join-tile
>
  {#if stream && hasVideo}
    <video
      class={cn("absolute inset-0 size-full object-cover", mirrored && "-scale-x-100")}
      autoplay
      playsinline
      muted
      {@attach attachStream(stream)}
    ></video>
  {:else}
    <div class="flex flex-col items-center gap-2 text-[13px] text-muted-foreground">
      <VideoOff class="size-5" />
      <span>{m.calls_doorway_camera_off()}</span>
    </div>
  {/if}
</div>
