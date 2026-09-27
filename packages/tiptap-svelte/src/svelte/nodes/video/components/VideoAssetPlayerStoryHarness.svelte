<script lang="ts" module>
  import type {
    VideoPlayback,
    VideoSurfaceKind,
    VideoTranscript,
  } from "#svelte/nodes/video/types.ts";

  export interface StoryVideoReaction {
    id: string;
    memberId: string;
    emoji: string;
    timeMs: number;
    member: { user: { name: string; image: string | null } };
  }

  export interface VideoPlayerStoryFixture {
    asset: Record<string, unknown> | "loading" | null;
    playback: VideoPlayback | "notFound";
    reactions?: ReadonlyArray<StoryVideoReaction>;
    transcript?: VideoTranscript;
    momentActions: boolean;
  }
</script>

<script lang="ts">
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { onDestroy, untrack } from "svelte";
  import { setVideoAdapter } from "#svelte/nodes/video/adapter.ts";
  import { setVideoMomentActions } from "#svelte/nodes/video/momentActions.ts";
  import { provideVideoPlayerRegistry } from "#svelte/nodes/video/playerRegistry.svelte.ts";
  import {
    COMPLETE,
    STORY_MEMBER_ID,
    setStoryZero,
    UNKNOWN,
  } from "#svelte/nodes/video/storyZero.ts";
  import VideoAssetPlayer from "./VideoAssetPlayer.svelte";

  interface Props {
    fixture: VideoPlayerStoryFixture;
    surface?: VideoSurfaceKind;
    startAtMs?: number;
  }

  const { fixture, surface = "post", startAtMs }: Props = $props();

  const FILE_UPLOAD_ID = "upload-story";
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });

  let reactions = $state<StoryVideoReaction[]>(untrack(() => [...(fixture.reactions ?? [])]));
  let log = $state("Nothing yet");

  setStoryZero((queryName) => {
    if (queryName === "videoMomentReactions.byFileUploadId") {
      return { current: reactions, details: COMPLETE };
    }

    if (fixture.asset === "loading") return { current: undefined, details: UNKNOWN };

    return { current: fixture.asset ?? undefined, details: COMPLETE };
  });

  setVideoAdapter({
    playbackQueryOptions: (id) => ({
      queryKey: ["story-video-playback", id],
      queryFn: () =>
        fixture.playback === "notFound"
          ? Promise.reject(new Error("NotFoundError"))
          : Promise.resolve(fixture.playback),
    }),
    transcriptQueryOptions: (id) => ({
      queryKey: ["story-video-transcript", id],
      queryFn: () =>
        Promise.resolve(fixture.transcript ?? { transcriptStatus: "None" as const, cues: [] }),
    }),
    imageResolver: (image) => image ?? undefined,
    openMoment: () => Promise.resolve("unavailable" as const),
    onOutcome: (outcome) => {
      log = `Captured ${outcome.event}`;
    },
  });

  provideVideoPlayerRegistry();

  if (untrack(() => fixture.momentActions)) {
    setVideoMomentActions({
      surface: "post",
      replyAt: (moment) => {
        log = `Reply at ${moment.timeMs} ms`;
      },
      quoteAt: (quote) => {
        log = `Quote "${quote.text}" at ${quote.timeMs} ms`;
      },
      react: ({ emoji, timeMs }) => {
        reactions.push({
          id: `reaction-${reactions.length + 1}`,
          memberId: STORY_MEMBER_ID,
          emoji,
          timeMs,
          member: { user: { name: "Bruno St John", image: null } },
        });
      },
      unreact: ({ id }) => {
        reactions = reactions.filter((reaction) => reaction.id !== id);
      },
    });
  }

  onDestroy(() => client.clear());
</script>

<QueryClientProvider {client}>
  <div class="flex max-w-[720px] flex-col gap-3 text-foreground">
    <VideoAssetPlayer
      fileUploadId={FILE_UPLOAD_ID}
      title="Onboarding walkthrough.mp4"
      {surface}
      {startAtMs}
    />
    <span class="text-[13px] text-muted-foreground">{log}</span>
  </div>
</QueryClientProvider>
