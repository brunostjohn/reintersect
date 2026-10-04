<script lang="ts" module>
  import type { VideoMarker } from "@reintersect/ui/video-player";
  import type {
    VideoAssetData,
    VideoPlayback,
    VideoPlaybackStatus,
    VideoTranscriptStatus,
  } from "#svelte/nodes/video/types.ts";
  import type { VideoPlayerStoryFixture } from "./VideoAssetPlayerStoryHarness.svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import VideoAssetPlayerStoryHarness from "./VideoAssetPlayerStoryHarness.svelte";

  const { Story } = defineMeta({
    title: "Video/VideoAssetPlayer",
    component: VideoAssetPlayerStoryHarness,
  });

  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };
  const MUX_DEMO_PLAYBACK_ID = "DS00Spx1CV902MCtPj5WknGlR102V5HFkDe";
  const BLURHASH = "LEHV6nWB2yk8pyo0adR*.7kCMdnj";
  const DURATION_MS = 65_000;

  const assetData = (
    status: VideoPlaybackStatus,
    transcriptStatus: VideoTranscriptStatus = "Pending",
  ): VideoAssetData => ({
    status,
    playbackId: status === "ready" ? MUX_DEMO_PLAYBACK_ID : null,
    durationMs: status === "ready" ? DURATION_MS : null,
    aspectRatio: "16:9",
    transcriptStatus,
    posterUrl: null,
    blurhash: BLURHASH,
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

  interface StoryReactionOptions {
    id: string;
    emoji: string;
    timeMs: number;
    name: string;
    own?: boolean;
  }

  const reaction = ({
    id,
    emoji,
    timeMs,
    name,
    own = false,
  }: StoryReactionOptions): VideoMarker => ({
    id,
    emoji,
    timeMs,
    actorName: name,
    actorImage: null,
    own,
  });

  const REACTIONS = [
    reaction({ id: "r1", emoji: "❤️", timeMs: 4000, name: "Ada Lovelace" }),
    reaction({ id: "r2", emoji: "👍", timeMs: 4400, name: "Grace Hopper" }),
    reaction({ id: "r3", emoji: "🎉", timeMs: 21_000, name: "Bruno St John", own: true }),
    reaction({ id: "r4", emoji: "👀", timeMs: 38_000, name: "Alan Turing" }),
    reaction({ id: "r5", emoji: "😂", timeMs: 38_300, name: "Ada Lovelace" }),
    reaction({ id: "r6", emoji: "❤️", timeMs: 38_500, name: "Grace Hopper" }),
  ];

  const TRANSCRIPT = {
    transcriptStatus: "Ready" as const,
    cues: [
      { seq: 0, startMs: 0, endMs: 4000, text: "Here is the new onboarding flow end to end." },
      {
        seq: 1,
        startMs: 4000,
        endMs: 9500,
        text: "First the workspace name, then the invite step.",
      },
      { seq: 2, startMs: 9500, endMs: 16_000, text: "Invites now accept a pasted list of emails." },
      {
        seq: 3,
        startMs: 16_000,
        endMs: 24_000,
        text: "The last screen picks the first circle to join.",
      },
      {
        seq: 4,
        startMs: 24_000,
        endMs: 31_000,
        text: "That is the whole thing, tell me what feels slow.",
      },
    ],
  };

  const fixtures = {
    loading: { asset: null, assetStatus: "loading", playback: null, momentActions: true },
    uploading: { asset: assetData("uploading"), playback: PREPARING_PLAYBACK, momentActions: true },
    preparing: { asset: assetData("preparing"), playback: PREPARING_PLAYBACK, momentActions: true },
    preparingWithoutRow: {
      asset: { ...assetData("preparing"), blurhash: null },
      playback: PREPARING_PLAYBACK,
      momentActions: true,
    },
    incomplete: {
      asset: assetData("ready"),
      assetStatus: "incomplete",
      playback: READY_PLAYBACK,
      momentActions: true,
    },
    ready: { asset: assetData("ready"), playback: READY_PLAYBACK, momentActions: true },
    errored: { asset: assetData("errored"), playback: PREPARING_PLAYBACK, momentActions: true },
    unavailable: { asset: null, playback: null, momentActions: true },
    lookupFailed: { asset: null, assetStatus: "error", playback: null, momentActions: true },
    withReactions: {
      asset: assetData("ready"),
      playback: READY_PLAYBACK,
      reactions: REACTIONS,
      momentActions: true,
    },
    transcriptReady: {
      asset: assetData("ready", "Ready"),
      playback: READY_PLAYBACK,
      reactions: REACTIONS,
      transcript: TRANSCRIPT,
      momentActions: true,
    },
    direct: {
      asset: assetData("ready", "Ready"),
      playback: READY_PLAYBACK,
      reactions: REACTIONS,
      transcript: TRANSCRIPT,
      momentActions: false,
    },
    readOnly: {
      asset: assetData("ready", "Ready"),
      playback: READY_PLAYBACK,
      reactions: REACTIONS,
      transcript: TRANSCRIPT,
      momentActions: true,
      readOnly: true,
    },
  } satisfies Record<string, VideoPlayerStoryFixture>;
</script>

<Story name="Loading" args={{ fixture: fixtures.loading }} />

<Story name="Uploading" args={{ fixture: fixtures.uploading }} />

<Story name="Preparing (blurhash)" args={{ fixture: fixtures.preparing }} />

<Story name="Preparing before the row syncs" args={{ fixture: fixtures.preparingWithoutRow }} />

<Story name="Ready (public Mux demo playback id)" args={{ fixture: fixtures.ready }} />

<Story
  name="Ready from a permalink at 0:21"
  args={{ fixture: fixtures.ready, startAtMs: 21_000 }}
/>

<Story name="Errored" args={{ fixture: fixtures.errored }} />

<Story name="Unavailable" args={{ fixture: fixtures.unavailable }} />

<Story name="Lookup failed" args={{ fixture: fixtures.lookupFailed }} />

<Story name="Incomplete (row while syncing)" args={{ fixture: fixtures.incomplete }} />

<Story name="Read-only viewer" args={{ fixture: fixtures.readOnly }} />

<Story name="With reactions" args={{ fixture: fixtures.withReactions }} />

<Story name="Transcript ready" args={{ fixture: fixtures.transcriptReady }} />

<Story name="No moment actions (DM)" args={{ fixture: fixtures.direct, surface: "other" }} />

<Story name="Phone" args={{ fixture: fixtures.transcriptReady }} globals={PHONE_VIEWPORT} />
