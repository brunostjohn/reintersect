<script lang="ts">
  import type { VideoMomentActions } from "#svelte/nodes/video/momentActions.ts";
  import type { VideoPlayerController } from "#svelte/nodes/video/playerController.svelte.ts";
  import VideoMomentLayer from "./VideoMomentLayer.svelte";

  interface Props {
    controller: VideoPlayerController;
    actions: VideoMomentActions;
  }

  const { controller, actions }: Props = $props();
</script>

<VideoMomentLayer fileUploadId="upload-1" title="demo.mp4" {controller} {actions} phone={false}>
  {#snippet children(slots)}
    {@render slots.overlay?.()}
  {/snippet}
</VideoMomentLayer>
