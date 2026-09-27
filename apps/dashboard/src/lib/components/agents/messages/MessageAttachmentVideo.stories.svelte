<script module lang="ts">
  import type { VideoPlayback } from "@reintersect/tiptap-svelte";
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

  const assetRow = (fileUploadId: string, status: string) => ({
    fileUploadId,
    status,
    playbackId: status === "Ready" ? MUX_DEMO_PLAYBACK_ID : null,
    durationMs: status === "Ready" ? DURATION_MS : null,
    aspectRatio: "16:9",
    transcriptStatus: "Pending",
    fileUpload: {
      fileName: "Checkout walkthrough.mp4",
      blurhash: BLURHASH,
      width: 1920,
      height: 1080,
      transformStatus: "Pending",
      transformRevision: 0,
    },
  });

  const ASSET_ROWS: Record<string, ReturnType<typeof assetRow>> = {
    "upload-preparing": assetRow("upload-preparing", "Preparing"),
    "upload-ready": assetRow("upload-ready", "Ready"),
    "upload-errored": assetRow("upload-errored", "Errored"),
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
  import { setVideoAdapter } from "@reintersect/tiptap-svelte";
  import { setContext } from "svelte";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import { STORY_COMPLETE, STORY_ZERO_SESSION } from "$lib/components/zero/storyZero";

  const fileUploadIdOf = (args: unknown) =>
    typeof args === "object" && args !== null && "fileUploadId" in args
      ? String(args.fileUploadId)
      : undefined;

  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: STORY_ZERO_SESSION,
    current: {},
    destroyView: () => undefined,
    materialize: (_query: unknown, _refetch: () => void, _options: unknown, args: unknown) => {
      const fileUploadId = fileUploadIdOf(args);

      return {
        current: fileUploadId === undefined ? undefined : ASSET_ROWS[fileUploadId],
        details: STORY_COMPLETE,
        destroy: () => undefined,
        updateTTL: () => undefined,
      };
    },
  });

  setVideoAdapter({
    playbackQueryOptions: (fileUploadId) => ({
      queryKey: ["story-attachment-video-playback", fileUploadId],
      queryFn: () =>
        Promise.resolve(fileUploadId === "upload-ready" ? READY_PLAYBACK : PREPARING_PLAYBACK),
    }),
    transcriptQueryOptions: (fileUploadId) => ({
      queryKey: ["story-attachment-video-transcript", fileUploadId],
      queryFn: () => Promise.resolve({ transcriptStatus: "None" as const, cues: [] }),
    }),
    imageResolver: (image) => image ?? undefined,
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
