<script module lang="ts">
  import { Schema } from "effect";

  const ReactArgs = Schema.Struct({
    id: Schema.String,
    fileUploadId: Schema.String,
    emoji: Schema.String,
    timeMs: Schema.Number,
  });

  const UnreactArgs = Schema.Struct({ id: Schema.String });

  const decodeReact = Schema.decodeUnknownOption(ReactArgs);

  const decodeUnreact = Schema.decodeUnknownOption(UnreactArgs);

  const VIEWER_NAME = "Theo Lindqvist";
</script>

<script lang="ts">
  import type { VideoMarker } from "@reintersect/ui/video-player";
  import type { Snippet } from "svelte";
  import type { StoryZeroMutation } from "$lib/components/agents/storyZero";
  import type {
    StoryTheme,
    StoryWidth,
  } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { videoMomentBucketMs } from "@reintersect/effect/schema/videoMoments";
  import { refreshableQuery, settledQuery, setVideoAdapter } from "@reintersect/tiptap-svelte";
  import { cn } from "@reintersect/ui/utils";
  import { Option } from "effect";
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import {
    STORY_MOMENT_MARKERS,
    STORY_VIDEO_ASSETS,
    STORY_VIDEO_PLAYBACK,
    STORY_VIDEO_TRANSCRIPT,
  } from "./trayStoryFixtures";

  interface Props {
    children: Snippet;
    theme?: StoryTheme;
    width?: StoryWidth;
    class?: string;
  }

  const { children, theme, width, class: className }: Props = $props();

  let markers = $state.raw<ReadonlyArray<VideoMarker>>(STORY_MOMENT_MARKERS);

  const mutate = ({ mutatorName, args }: StoryZeroMutation) => {
    const reacted = decodeReact(args);
    const removed = decodeUnreact(args);

    if (mutatorName === "videoMomentReaction.create" && Option.isSome(reacted)) {
      const { id, emoji, timeMs } = reacted.value;

      markers = [
        ...markers,
        {
          id,
          emoji,
          timeMs: videoMomentBucketMs(timeMs),
          actorName: VIEWER_NAME,
          actorImage: null,
          own: true,
        },
      ];
    }
    if (mutatorName === "videoMomentReaction.delete" && Option.isSome(removed)) {
      markers = markers.filter(({ id }) => id !== removed.value.id);
    }

    return Promise.resolve();
  };

  setVideoAdapter({
    useAsset: (args) => settledQuery(STORY_VIDEO_ASSETS.get(args().fileUploadId)),
    usePlayback: (args) =>
      refreshableQuery(
        settledQuery(STORY_VIDEO_PLAYBACK.get(args().fileUploadId)),
        () => undefined,
      ),
    useTranscript: () => refreshableQuery(settledQuery(STORY_VIDEO_TRANSCRIPT), () => undefined),
    useMomentReactions: () => ({
      get current() {
        return markers;
      },
      status: "complete",
      stale: false,
      error: undefined,
      details: { source: "static" },
    }),
    posterSources: () => [],
    openMoment: () => Promise.resolve("unavailable"),
    onOutcome: () => undefined,
  });
</script>

<ChatStoryProvider
  {theme}
  {width}
  {mutate}
  class={cn("max-h-[calc(100dvh-3rem)] overflow-y-auto", className)}
  >{@render children()}</ChatStoryProvider
>
