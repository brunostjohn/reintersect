<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { VideoSurfaceKind } from "#svelte/nodes/video/types.ts";
  import type { VideoMomentSlots } from "./VideoMomentLayer.svelte";
  import { VIDEO_MAX_HEIGHT, VIDEO_MAX_WIDTH, videoText } from "@reintersect/tiptap/isomorphic";
  import { IsPhone } from "@reintersect/ui/isMobile";
  import { cn } from "@reintersect/ui/utils";
  import { loadMediaElements, VideoSurface } from "@reintersect/ui/video-player";
  import { onMount, untrack } from "svelte";
  import { useContentHydration } from "#svelte/adapters/contentHydration.svelte.ts";
  import { useContentMutations } from "#svelte/adapters/contentMutations.ts";
  import { useVideoAdapter } from "#svelte/nodes/video/adapter.ts";
  import { useVideoMomentActions } from "#svelte/nodes/video/momentActions.ts";
  import { VideoPlayerController } from "#svelte/nodes/video/playerController.svelte.ts";
  import { useVideoPlayerRegistry } from "#svelte/nodes/video/playerRegistry.svelte.ts";
  import { useVideoAsset } from "#svelte/nodes/video/playerState.svelte.ts";
  import VideoMomentLayer from "./VideoMomentLayer.svelte";
  import { takeVideoProcessingPoster } from "./VideoPlaceholderNodeView.svelte";
  import VideoTranscript from "./VideoTranscript.svelte";

  interface Props {
    fileUploadId: string;
    title: string;
    size?: number | null;
    type?: string | null;
    durationMs?: number | null;
    aspectRatio?: string | null;
    surface?: VideoSurfaceKind;
    startAtMs?: number;
    editable?: boolean;
    deferMedia?: boolean;
    onRemove?: () => void;
    class?: string;
  }

  const {
    fileUploadId,
    title,
    size = null,
    type = null,
    durationMs = null,
    aspectRatio = null,
    surface,
    startAtMs,
    editable = false,
    deferMedia = false,
    onRemove,
    class: className,
  }: Props = $props();

  const PROCESSING_PHASES: ReadonlySet<string> = new Set(["pending", "uploading", "preparing"]);

  const adapter = useVideoAdapter();
  const registry = useVideoPlayerRegistry();
  const momentActions = useVideoMomentActions();
  const mutations = useContentMutations();
  const hydration = useContentHydration();
  const viewport = new IsPhone();
  const controller = new VideoPlayerController();
  const asset = useVideoAsset({
    fileUploadId: () => fileUploadId,
    title: () => title,
    aspectRatio: () => aspectRatio,
    durationMs: () => durationMs,
    controller,
  });

  const processingPoster = takeVideoProcessingPoster(untrack(() => fileUploadId));

  const processing = $derived(PROCESSING_PHASES.has(asset.phase));
  const posterUrl = $derived(asset.posterUrl ?? (processing ? processingPoster : null));
  const phone = $derived(hydration.current && viewport.current);
  const copyText = $derived(
    videoText({
      id: fileUploadId,
      title,
      size: size ?? 0,
      type: type ?? "",
      durationMs,
      aspectRatio,
    }),
  );
  const moments = $derived(editable || !mutations.enabled ? undefined : momentActions);
  const readOnlyMarkers = $derived(
    !(editable || mutations.enabled) && adapter?.useMomentReactions !== undefined,
  );
  const playSurface = $derived(surface ?? momentActions?.surface ?? "other");

  const initialStartAtMs = untrack(() => startAtMs);
  if (initialStartAtMs !== undefined) {
    controller.seekFrom("permalink", initialStartAtMs, { play: false });
  }

  const register: Attachment<HTMLElement> = (root) => {
    if (!registry) return;

    const id = fileUploadId;
    const touch = () => registry.touch(id, root);
    const unregister = registry.register(id, { controller, root });

    root.addEventListener("pointerdown", touch);

    return () => {
      root.removeEventListener("pointerdown", touch);
      unregister();
    };
  };

  const revokeProcessingPoster = () => {
    if (processingPoster) URL.revokeObjectURL(processingPoster);
  };

  $effect(() => {
    if (!processing) revokeProcessingPoster();
  });

  onMount(() => {
    void loadMediaElements().catch(() => undefined);

    const stopFirstPlay = controller.onFirstPlay(() => {
      adapter?.onOutcome({
        event: "video_played",
        fileUploadId,
        surface: playSurface,
        startSource: controller.startSource(Date.now()),
        durationMs: asset.durationMs,
      });
    });

    return () => {
      stopFirstPlay();
      revokeProcessingPoster();
    };
  });
</script>

{#snippet surfaceWith(slots: VideoMomentSlots)}
  <VideoSurface
    {title}
    {controller}
    {phone}
    {startAtMs}
    phase={asset.phase}
    aspectRatio={asset.aspectRatio}
    durationMs={asset.durationMs}
    playbackId={asset.playbackId}
    tokens={asset.tokens}
    {posterUrl}
    blurhash={asset.blurhash}
    overlay={slots.overlay}
    markers={slots.markers}
    frame={slots.frame}
    canRemove={editable}
    {deferMedia}
    {onRemove}
  >
    {#snippet below()}
      {@render slots.below?.()}
      {#if asset.transcriptReady}
        <VideoTranscript
          {fileUploadId}
          {title}
          surface={playSurface}
          {controller}
          {phone}
          durationMs={asset.durationMs}
          actions={moments}
        />
      {/if}
    {/snippet}
  </VideoSurface>
{/snippet}

<div
  data-type="video"
  data-id={fileUploadId}
  data-title={title}
  data-size={size}
  data-mime-type={type}
  data-duration-ms={durationMs}
  data-aspect-ratio={aspectRatio}
  hidden
  aria-hidden="true"
>
  {copyText}
</div>
<div
  data-rei-copy-ignore
  class={cn("w-full", className)}
  style:--video-max-w="{VIDEO_MAX_WIDTH}px"
  style:--video-max-h="{VIDEO_MAX_HEIGHT}px"
  {@attach register}
>
  {#if moments || readOnlyMarkers}
    <VideoMomentLayer {fileUploadId} {title} {controller} {phone} actions={moments}>
      {#snippet children(slots)}
        {@render surfaceWith(slots)}
      {/snippet}
    </VideoMomentLayer>
  {:else}
    {@render surfaceWith({})}
  {/if}
</div>
