<script module lang="ts">
  import type {
    VideoAssetData,
    VideoPlayback,
    VideoPlaybackStatus,
  } from "@reintersect/tiptap-svelte";
  import type { MessageAttachmentView } from "$lib/components/agents/model";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import MessageAttachmentVideo from "./MessageAttachmentVideo.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Message attachment video",
    component: MessageAttachmentVideo,
  });

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });

  const MUX_DEMO_PLAYBACK_ID = "DS00Spx1CV902MCtPj5WknGlR102V5HFkDe";
  const BLURHASH = "LEHV6nWB2yk8pyo0adR*.7kCMdnj";
  const DURATION_MS = 65_000;

  const assetData = (status: VideoPlaybackStatus): VideoAssetData => ({
    status,
    playbackId: status === "ready" ? MUX_DEMO_PLAYBACK_ID : null,
    durationMs: status === "ready" ? DURATION_MS : null,
    aspectRatio: "16:9",
    transcriptStatus: "Pending",
    posterUrl: null,
    blurhash: BLURHASH,
  });

  const ASSET_DATA: Record<string, VideoAssetData> = {
    "upload-pending": { ...assetData("preparing"), blurhash: null },
    "upload-preparing": assetData("preparing"),
    "upload-ready": assetData("ready"),
    "upload-errored": assetData("errored"),
  };

  const READY_PLAYBACK: VideoPlayback = {
    status: "ready",
    playbackId: MUX_DEMO_PLAYBACK_ID,
    tokens: { playback: "", thumbnail: "", storyboard: "" },
    expiresAt: null,
    durationMs: DURATION_MS,
    aspectRatio: "16:9",
  };

  const PREPARING_PLAYBACK: VideoPlayback = {
    ...READY_PLAYBACK,
    status: "preparing",
    playbackId: null,
    tokens: null,
  };

  const videoView = (fileUploadId: string): MessageAttachmentView => ({
    fileUploadId,
    fileName: "Checkout walkthrough.mp4",
    mimeType: "video/mp4",
    fileSize: 48_000_000,
    downloadable: true,
    width: 1920,
    height: 1080,
    blurhash: BLURHASH,
  });
</script>

<script lang="ts">
  import { refreshableQuery, settledQuery, setVideoAdapter } from "@reintersect/tiptap-svelte";

  setVideoAdapter({
    useAsset: (args) => settledQuery(ASSET_DATA[args().fileUploadId]),
    usePlayback: (args) =>
      refreshableQuery(
        settledQuery(args().fileUploadId === "upload-ready" ? READY_PLAYBACK : PREPARING_PLAYBACK),
        () => undefined,
      ),
    posterSources: () => [],
    openMoment: () => Promise.resolve("unavailable" as const),
    onOutcome: () => undefined,
  });
</script>

{#snippet frame(view: MessageAttachmentView)}
  <QueryClientProvider client={queryClient}>
    <div class="bg-background mx-auto w-[36rem] max-w-full rounded-xl p-4">
      <MessageAttachmentVideo {view} />
    </div>
  </QueryClientProvider>
{/snippet}

<Story name="Pending before the row syncs" asChild>
  {@render frame(videoView("upload-pending"))}
</Story>

<Story name="Preparing" asChild>{@render frame(videoView("upload-preparing"))}</Story>

<Story name="Ready (public Mux demo playback id)" asChild>
  {@render frame(videoView("upload-ready"))}
</Story>

<Story name="Errored" asChild>{@render frame(videoView("upload-errored"))}</Story>
