<script module lang="ts">
  import type { VideoPlayback } from "@reintersect/tiptap-svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import MdxVideo from "./MdxVideo.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/MDX/Video",
    component: MdxVideo,
  });

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });

  const MUX_DEMO_PLAYBACK_ID = "DS00Spx1CV902MCtPj5WknGlR102V5HFkDe";
  const DURATION_MS = 65_000;

  const assetRow = (fileUploadId: string, status: string) => ({
    fileUploadId,
    status,
    playbackId: status === "Ready" ? MUX_DEMO_PLAYBACK_ID : null,
    durationMs: status === "Ready" ? DURATION_MS : null,
    aspectRatio: "16:9",
    transcriptStatus: "Pending",
    fileUpload: {
      fileName: "Onboarding walkthrough.mp4",
      blurhash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj",
      width: 1920,
      height: 1080,
      transformStatus: "Pending",
      transformRevision: 0,
    },
  });

  const ASSET_ROWS: Record<string, ReturnType<typeof assetRow>> = {
    "upload-processing": assetRow("upload-processing", "Preparing"),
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
</script>

<script lang="ts">
  import { setVideoAdapter } from "@reintersect/tiptap-svelte";
  import { setContext } from "svelte";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import {
    STORY_COMPLETE,
    STORY_UNKNOWN,
    STORY_ZERO_SESSION,
  } from "$lib/components/zero/storyZero";

  const fileUploadIdOf = (args: unknown) =>
    typeof args === "object" && args !== null && "fileUploadId" in args
      ? String(args.fileUploadId)
      : undefined;

  const assetView = (args: unknown) => {
    const fileUploadId = fileUploadIdOf(args);

    if (fileUploadId === "upload-loading") return { current: undefined, details: STORY_UNKNOWN };

    return {
      current: fileUploadId === undefined ? undefined : ASSET_ROWS[fileUploadId],
      details: STORY_COMPLETE,
    };
  };

  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: STORY_ZERO_SESSION,
    current: {},
    destroyView: () => undefined,
    materialize: (_query: unknown, _refetch: () => void, _options: unknown, args: unknown) => ({
      ...assetView(args),
      destroy: () => undefined,
      updateTTL: () => undefined,
    }),
  });

  setVideoAdapter({
    playbackQueryOptions: (fileUploadId) => ({
      queryKey: ["story-mdx-video-playback", fileUploadId],
      queryFn: () =>
        Promise.resolve(fileUploadId === "upload-ready" ? READY_PLAYBACK : PREPARING_PLAYBACK),
    }),
    transcriptQueryOptions: (fileUploadId) => ({
      queryKey: ["story-mdx-video-transcript", fileUploadId],
      queryFn: () => Promise.resolve({ transcriptStatus: "None" as const, cues: [] }),
    }),
    imageResolver: (image) => image ?? undefined,
    openMoment: () => Promise.resolve("unavailable" as const),
    onOutcome: () => undefined,
  });
</script>

{#snippet frame(props: Record<string, unknown>)}
  <QueryClientProvider client={queryClient}>
    <div class="bg-background mx-auto max-w-2xl rounded-xl p-4">
      <MdxVideo {props} />
    </div>
  </QueryClientProvider>
{/snippet}

<Story name="Loading" asChild>{@render frame({ assetId: "upload-loading" })}</Story>

<Story name="Processing" asChild>{@render frame({ assetId: "upload-processing" })}</Story>

<Story name="Ready" asChild>{@render frame({ assetId: "upload-ready" })}</Story>

<Story name="Ready at 0:21" asChild>
  {@render frame({ assetId: "upload-ready", start: "21" })}
</Story>

<Story name="Error" asChild>{@render frame({ assetId: "upload-errored" })}</Story>

<Story name="Empty (missing id)" asChild>{@render frame({ start: 12 })}</Story>
