<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Attachment } from "svelte/attachments";
  import type { VideoTokens } from "./types.ts";
  import type { VideoController } from "./videoController.svelte.ts";
  import { m } from "@reintersect/copy/messages";
  import { Shimmer } from "#lib/components/ai-elements/shimmer/index.js";
  import { MediaState } from "./mediaState.svelte.ts";
  import VideoControls, {
    VIDEO_CHROME_AUTOHIDE_CLASS,
    VIDEO_CHROME_HEIGHT_CLASS,
    VIDEO_CONTROLLER_BREAKPOINTS,
  } from "./VideoControls.svelte";
  import VideoPipPlaceholder from "./VideoPipPlaceholder.svelte";

  interface Props {
    playbackId: string;
    tokens: VideoTokens;
    posterUrl: string | null;
    startAtMs?: number;
    controller: VideoController;
    phone: boolean;
    overlay?: Snippet;
    markers?: Snippet;
    frame?: Snippet;
  }

  const {
    playbackId,
    tokens,
    posterUrl,
    startAtMs,
    controller,
    phone,
    overlay,
    markers,
    frame,
  }: Props = $props();

  const media = new MediaState();

  const REDUCED_MOTION_CLASS =
    "motion-reduce:[--media-control-transition-in:none] motion-reduce:[--media-control-transition-out:none] motion-reduce:[--media-menu-transition-in:none] motion-reduce:[--media-menu-transition-out:none] motion-reduce:[--media-range-thumb-transition:none] motion-reduce:[--media-range-track-transition:none] motion-reduce:[--media-button-icon-transition:none] motion-reduce:[--media-preview-transition-duration-in:0s] motion-reduce:[--media-preview-transition-duration-out:0s]";

  const storyboardSrc = $derived(
    tokens.storyboard
      ? `https://image.mux.com/${playbackId}/storyboard.vtt?token=${tokens.storyboard}`
      : `https://image.mux.com/${playbackId}/storyboard.vtt`,
  );

  const setTokens: Attachment<HTMLVideoElement> = (element) => {
    Object.assign(element, {
      tokens: {
        playback: tokens.playback || undefined,
        thumbnail: tokens.thumbnail || undefined,
        storyboard: tokens.storyboard || undefined,
      },
    });
  };
</script>

<media-controller
  {@attach media.attach}
  breakpoints={VIDEO_CONTROLLER_BREAKPOINTS}
  autohide="2"
  class={[
    "absolute inset-0 size-full [--media-object-fit:contain]",
    VIDEO_CHROME_HEIGHT_CLASS,
    REDUCED_MOTION_CLASS,
  ]}
>
  <mux-video
    slot="media"
    class="size-full"
    playback-id={playbackId}
    playback-token={tokens.playback || undefined}
    stream-type="on-demand"
    start-time={startAtMs ? startAtMs / 1000 : undefined}
    playsinline
    crossorigin="anonymous"
    {@attach controller.attach}
    {@attach setTokens}
  >
    <track kind="metadata" label="thumbnails" default src={storyboardSrc}>
  </mux-video>
  {#if posterUrl}
    <media-poster-image
      slot="poster"
      src={posterUrl}
      class="[--media-object-fit:cover]"
    ></media-poster-image>
  {/if}
  <media-loading-indicator slot="centered-chrome" loadingdelay="400">
    <span
      slot="icon"
      aria-hidden="true"
      class="rounded-full bg-primary-foreground/75 px-3 py-1.5 text-[13px] leading-5 text-primary backdrop-blur-lg"
    >
      <Shimmer as="span">{m.video_player_loading()}</Shimmer>
    </span>
  </media-loading-indicator>
  {#if media.pip}
    <div noautohide class="absolute inset-0 z-[12] bg-black">
      <VideoPipPlaceholder />
    </div>
  {/if}
  {#if frame}
    <div noautohide class="pointer-events-none absolute inset-0 z-[15]">
      {@render frame()}
    </div>
  {/if}
  {#if overlay}
    <div class={VIDEO_CHROME_AUTOHIDE_CLASS}>
      {@render overlay()}
    </div>
  {/if}
  <VideoControls {phone} timeRangeOverlay={markers} />
</media-controller>
