<script module lang="ts">
  import type { VideoPlayback } from "#svelte/nodes/video/types.ts";
  import type { VideoPlayerStoryFixture } from "./VideoAssetPlayerStoryHarness.svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import StaticVideo from "./StaticVideo.svelte";
  import VideoAssetPlayerStoryHarness from "./VideoAssetPlayerStoryHarness.svelte";
  import VideoNode from "./VideoNode.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/Video Node",
    component: VideoNode,
  });

  const MUX_DEMO_PLAYBACK_ID = "DS00Spx1CV902MCtPj5WknGlR102V5HFkDe";
  const DURATION_MS = 65_000;

  const LANDSCAPE_POSTER =
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='320' height='180' viewBox='0 0 320 180'%3E%3Crect width='320' height='180' fill='%2327272a'/%3E%3Cpath d='m0 140 70-60 50 40 60-75 140 95H0Z' fill='%2352525b'/%3E%3C/svg%3E";
  const PORTRAIT_POSTER =
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='320' viewBox='0 0 180 320'%3E%3Crect width='180' height='320' fill='%2327272a'/%3E%3Ccircle cx='90' cy='120' r='48' fill='%2352525b'/%3E%3Cpath d='M20 320c0-70 30-120 70-120s70 50 70 120Z' fill='%2352525b'/%3E%3C/svg%3E";
  const MISSING_POSTER = "https://example.invalid/poster.webp";

  const NODE = {
    id: "upload-story",
    title: "Onboarding walkthrough.mp4",
    size: 48_000_000,
    type: "video/mp4",
    durationMs: DURATION_MS,
    aspectRatio: "16:9",
  };

  const assetRow = (status: string) => ({
    fileUploadId: NODE.id,
    status,
    playbackId: status === "Ready" ? MUX_DEMO_PLAYBACK_ID : null,
    durationMs: status === "Ready" ? DURATION_MS : null,
    aspectRatio: "16:9",
    transcriptStatus: "Pending",
    fileUpload: {
      fileName: NODE.title,
      blurhash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj",
      width: 1920,
      height: 1080,
      transformStatus: "Pending",
      transformRevision: 0,
    },
  });

  const READY_PLAYBACK: VideoPlayback = {
    status: "ready",
    playbackId: MUX_DEMO_PLAYBACK_ID,
    tokens: { playback: "", thumbnail: "", storyboard: "" },
    expiresAt: null,
    durationMs: DURATION_MS,
    aspectRatio: "16:9",
  };

  const fixtures = {
    ready: { asset: assetRow("Ready"), playback: READY_PLAYBACK, momentActions: true },
    preparing: {
      asset: assetRow("Preparing"),
      playback: { ...READY_PLAYBACK, status: "preparing", playbackId: null, tokens: null },
      momentActions: true,
    },
  } satisfies Record<string, VideoPlayerStoryFixture>;
</script>

<script lang="ts">
  import { setRichContentInteractive } from "#svelte/richContentInteractive.ts";

  setRichContentInteractive(() => false);
</script>

<Story name="Interactive, ready">
  <VideoAssetPlayerStoryHarness fixture={fixtures.ready} />
</Story>

<Story name="Interactive, preparing">
  <VideoAssetPlayerStoryHarness fixture={fixtures.preparing} />
</Story>

<Story name="Static, read-only chooser">
  <div class="max-w-[720px]"><VideoNode {...NODE} /></div>
</Story>

<Story name="Static, with poster">
  <div class="max-w-[720px]"><StaticVideo {...NODE} posterSources={[LANDSCAPE_POSTER]} /></div>
</Story>

<Story name="Static, poster failed, falls back">
  <div class="max-w-[720px]">
    <StaticVideo {...NODE} posterSources={[MISSING_POSTER, LANDSCAPE_POSTER]} />
  </div>
</Story>

<Story name="Static, portrait">
  <div class="max-w-[720px]">
    <StaticVideo
      {...NODE}
      title="Standup from the train.mov"
      type="video/quicktime"
      aspectRatio="9:16"
      posterSources={[PORTRAIT_POSTER]}
    />
  </div>
</Story>
