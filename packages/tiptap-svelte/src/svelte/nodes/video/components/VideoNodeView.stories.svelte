<script module lang="ts">
  import type {
    VideoAssetData,
    VideoPlayback,
    VideoPlaybackStatus,
  } from "#svelte/nodes/video/types.ts";
  import type { VideoPlayerStoryFixture } from "./VideoAssetPlayerStoryHarness.svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import VideoNodeViewStoryHarness from "./VideoNodeViewStoryHarness.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/Video Node View",
    component: VideoNodeViewStoryHarness,
  });

  const MUX_DEMO_PLAYBACK_ID = "DS00Spx1CV902MCtPj5WknGlR102V5HFkDe";
  const DURATION_MS = 65_000;

  const assetData = (status: VideoPlaybackStatus): VideoAssetData => ({
    status,
    playbackId: status === "ready" ? MUX_DEMO_PLAYBACK_ID : null,
    durationMs: status === "ready" ? DURATION_MS : null,
    aspectRatio: "16:9",
    transcriptStatus: "Pending",
    posterUrl: null,
    blurhash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj",
  });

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

  const fixtures = {
    loading: { asset: null, assetStatus: "loading", playback: null, momentActions: false },
    uploading: {
      asset: assetData("uploading"),
      playback: PREPARING_PLAYBACK,
      momentActions: false,
    },
    preparing: {
      asset: assetData("preparing"),
      playback: PREPARING_PLAYBACK,
      momentActions: false,
    },
    ready: { asset: assetData("ready"), playback: READY_PLAYBACK, momentActions: false },
    errored: { asset: assetData("errored"), playback: PREPARING_PLAYBACK, momentActions: false },
    unavailable: { asset: null, playback: null, momentActions: false },
  } satisfies Record<string, VideoPlayerStoryFixture>;
</script>

<Story name="Loading" args={{ fixture: fixtures.loading }} />

<Story name="Uploading" args={{ fixture: fixtures.uploading }} />

<Story name="Preparing" args={{ fixture: fixtures.preparing }} />

<Story name="Ready" args={{ fixture: fixtures.ready }} />

<Story name="Errored" args={{ fixture: fixtures.errored }} />

<Story name="Unavailable" args={{ fixture: fixtures.unavailable }} />

<Story name="Selected" args={{ fixture: fixtures.ready, selected: true }} />
