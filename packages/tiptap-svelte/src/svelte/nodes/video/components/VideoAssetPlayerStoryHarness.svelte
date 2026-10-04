<script lang="ts" module>
  import type { VideoMarker } from "@reintersect/ui/video-player";
  import type { ReactiveQueryStatus } from "#svelte/adapters/reactiveQuery.ts";
  import type { VideoAdapter } from "#svelte/nodes/video/adapter.ts";
  import type {
    RefreshableQuery,
    VideoAssetData,
    VideoPlayback,
    VideoSurfaceKind,
    VideoTranscript,
  } from "#svelte/nodes/video/types.ts";
  import { refreshableQuery } from "#svelte/nodes/video/adapter.ts";

  export interface VideoPlayerStoryFixture {
    asset: VideoAssetData | null;
    assetStatus?: ReactiveQueryStatus;
    playback: VideoPlayback | null;
    reactions?: ReadonlyArray<VideoMarker>;
    transcript?: VideoTranscript;
    momentActions: boolean;
    readOnly?: boolean;
  }

  interface StoryQueryOptions<T> {
    current: T | undefined;
    status: ReactiveQueryStatus;
  }

  function storyQuery<T>(read: () => StoryQueryOptions<T>): RefreshableQuery<T> {
    return refreshableQuery(
      {
        get current() {
          return read().current;
        },
        get status() {
          return read().status;
        },
        stale: false,
        error: undefined,
        details: { source: "static" },
      },
      () => undefined,
    );
  }

  const settledStatus = (value: unknown): ReactiveQueryStatus =>
    value === null || value === undefined ? "notFound" : "complete";

  export const storyVideoSlots = (fixture: () => VideoPlayerStoryFixture) =>
    ({
      useAsset: () =>
        storyQuery(() => ({
          current: fixture().asset ?? undefined,
          status: fixture().assetStatus ?? settledStatus(fixture().asset),
        })),
      usePlayback: (args) =>
        storyQuery(() => ({
          current: args().enabled ? (fixture().playback ?? undefined) : undefined,
          status: args().enabled ? settledStatus(fixture().playback) : "loading",
        })),
      useTranscript: () =>
        storyQuery(() => ({
          current: fixture().transcript ?? { transcriptStatus: "None" as const, cues: [] },
          status: "complete",
        })),
    }) satisfies Pick<VideoAdapter, "useAsset" | "usePlayback" | "useTranscript">;
</script>

<script lang="ts">
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { onDestroy, untrack } from "svelte";
  import { provideContentMutations } from "#svelte/adapters/contentMutations.ts";
  import { setVideoAdapter } from "#svelte/nodes/video/adapter.ts";
  import { setVideoMomentActions } from "#svelte/nodes/video/momentActions.ts";
  import { provideVideoPlayerRegistry } from "#svelte/nodes/video/playerRegistry.svelte.ts";
  import VideoAssetPlayer from "./VideoAssetPlayer.svelte";

  interface Props {
    fixture: VideoPlayerStoryFixture;
    surface?: VideoSurfaceKind;
    startAtMs?: number;
  }

  const { fixture, surface = "post", startAtMs }: Props = $props();

  const FILE_UPLOAD_ID = "upload-story";
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });

  let reactions = $state<VideoMarker[]>(untrack(() => [...(fixture.reactions ?? [])]));
  let log = $state("Nothing yet");

  provideContentMutations(() => !fixture.readOnly);

  setVideoAdapter({
    ...storyVideoSlots(() => fixture),
    useMomentReactions: () => ({
      get current() {
        return reactions;
      },
      status: "complete",
      stale: false,
      error: undefined,
      details: { source: "static" },
    }),
    posterSources: () => [],
    openMoment: () => Promise.resolve("unavailable"),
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
          emoji,
          timeMs,
          actorName: "Bruno St John",
          actorImage: null,
          own: true,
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
