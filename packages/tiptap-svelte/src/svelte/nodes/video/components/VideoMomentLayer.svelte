<script lang="ts" module>
  import type { Snippet } from "svelte";

  export interface VideoMomentSlots {
    overlay?: Snippet;
    markers?: Snippet;
    frame?: Snippet;
    below?: Snippet;
  }
</script>

<script lang="ts">
  import type {
    VideoMarker,
    VideoReactionEmoji,
    VideoReactionSource,
    VideoReactionToggle,
  } from "@reintersect/ui/video-player";
  import type { Attachment } from "svelte/attachments";
  import type { VideoMomentActions } from "#svelte/nodes/video/momentActions.ts";
  import type { VideoPlayerController } from "#svelte/nodes/video/playerController.svelte.ts";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { ReactionKeyFromString } from "@reintersect/effect/schema";
  import { videoMomentBucketMs } from "@reintersect/effect/schema/videoMoments";
  import { videoMomentLabel } from "@reintersect/tiptap/isomorphic";
  import {
    VideoPauseOverlay,
    VideoReactionBursts,
    VideoReactionMarkers,
  } from "@reintersect/ui/video-player";
  import { queries } from "@reintersect/zero";
  import { useZero, useZeroQuery } from "@reintersect/zero-svelte";
  import { Match, Option, Schema } from "effect";
  import { useOptionalCustomEmojiAdapter } from "#svelte/nodes/customEmoji/adapter.ts";
  import { useVideoAdapter } from "#svelte/nodes/video/adapter.ts";

  interface Props {
    fileUploadId: string;
    title: string;
    controller: VideoPlayerController;
    actions: VideoMomentActions;
    phone: boolean;
    children: Snippet<[VideoMomentSlots]>;
  }

  const { fileUploadId, title, controller, actions, phone, children }: Props = $props();

  const MS_PER_SECOND = 1000;
  const PREVIEW_TIME_ATTRIBUTE = "mediapreviewtime";
  const UNAVAILABLE_EMOJI: VideoReactionEmoji = { kind: "unicode", value: ":?:" };

  const z = useZero();
  const adapter = useVideoAdapter();
  const customEmoji = useOptionalCustomEmojiAdapter();
  const reactions = useZeroQuery(() =>
    queries.videoMomentReactions.byFileUploadId({ fileUploadId }),
  );

  let previewTimeMs = $state<number | null>(null);
  let scrubberElement = $state.raw<HTMLElement | null>(null);
  let bursts = $state<VideoReactionBursts | undefined>();

  const memberId = $derived(z.context?.memberId);
  const markers = $derived(
    reactions.current.map(
      (row): VideoMarker => ({
        id: row.id,
        emoji: row.emoji,
        timeMs: row.timeMs,
        actorName: userDisplayName(row.member?.user, "") || undefined,
        actorImage: adapter?.imageResolver(row.member?.user?.image) ?? null,
        own: row.memberId === memberId,
      }),
    ),
  );
  const playheadBucketMs = $derived(videoMomentBucketMs(controller.currentTimeMs));
  const ownAtPlayhead = $derived(
    markers.filter((marker) => marker.own && marker.timeMs === playheadBucketMs),
  );
  const activeEmojis = $derived(new Set(ownAtPlayhead.map((marker) => marker.emoji)));
  const scrubber = $derived({
    element: scrubberElement,
    fraction: controller.durationMs > 0 ? controller.currentTimeMs / controller.durationMs : 0,
  });
  const paused = $derived(
    controller.paused && !controller.ended && !controller.seeking && controller.currentTimeMs > 0,
  );

  const resolveEmoji = (reactionKey: string) =>
    Schema.decodeOption(ReactionKeyFromString)(reactionKey).pipe(
      Option.flatMap(
        Match.typeTags<typeof ReactionKeyFromString.Type, Option.Option<VideoReactionEmoji>>()({
          unicode: ({ emoji }) => Option.some({ kind: "unicode", value: emoji }),
          custom: ({ customEmojiId }) =>
            Option.map(Option.fromNullable(customEmoji?.byId(customEmojiId)), (record) => ({
              kind: "image",
              name: record.name,
              src: record.src,
              srcset: record.srcset,
              muted: record.deletedAt !== null,
            })),
        }),
      ),
      Option.getOrElse(() => UNAVAILABLE_EMOJI),
    );

  const watchPreviewTime: Attachment<HTMLElement> = (node) => {
    const range = node.closest("media-control-bar")?.querySelector("media-time-range");
    if (!(range instanceof HTMLElement)) return;

    const read = () => {
      const seconds = range.getAttribute(PREVIEW_TIME_ATTRIBUTE);
      previewTimeMs = seconds === null ? null : Number(seconds) * MS_PER_SECOND;
    };

    const observer = new MutationObserver(read);
    observer.observe(range, { attributes: true, attributeFilter: [PREVIEW_TIME_ATTRIBUTE] });
    read();
    scrubberElement = range;

    return () => {
      observer.disconnect();
      scrubberElement = null;
    };
  };

  const replyAt = () => {
    actions.replyAt(
      {
        assetId: fileUploadId,
        timeMs: Math.round(controller.currentTimeMs),
        label: videoMomentLabel(title),
      },
      "overlay",
    );
  };

  const react = (emoji: string, source: VideoReactionSource) => {
    const existing = ownAtPlayhead.find((marker) => marker.emoji === emoji);

    if (existing) {
      actions.unreact({ id: existing.id, fileUploadId, emoji: existing.emoji, source });
      return;
    }

    actions.react({ fileUploadId, emoji, timeMs: Math.round(controller.currentTimeMs), source });
    bursts?.fire(resolveEmoji(emoji));
  };

  const toggle = ({ emoji, timeMs, ownReactionId }: VideoReactionToggle) => {
    if (ownReactionId) {
      actions.unreact({ id: ownReactionId, fileUploadId, emoji, source: "marker_panel" });
      return;
    }

    actions.react({ fileUploadId, emoji, timeMs, source: "marker_panel" });
    bursts?.fire(resolveEmoji(emoji));
  };
</script>

{#snippet markersSlot()}
  <div class="contents" {@attach watchPreviewTime}>
    <VideoReactionMarkers
      {markers}
      durationMs={controller.durationMs}
      {previewTimeMs}
      {phone}
      {resolveEmoji}
      onToggle={toggle}
    />
  </div>
{/snippet}

{#snippet frameSlot()}
  <VideoReactionBursts
    bind:this={bursts}
    {markers}
    currentTimeMs={controller.currentTimeMs}
    playing={!(controller.paused || controller.ended || controller.seeking)}
    {resolveEmoji}
  />
{/snippet}

{#snippet pauseRow(variant: "overlay" | "bar")}
  <VideoPauseOverlay
    {variant}
    {phone}
    {activeEmojis}
    timeMs={controller.currentTimeMs}
    onReplyAt={replyAt}
    onReact={react}
    picker={actions.reactionPicker}
    {scrubber}
  />
{/snippet}

{#snippet overlaySlot()}
  {@render pauseRow("overlay")}
{/snippet}

{#snippet belowSlot()}
  {@render pauseRow("bar")}
{/snippet}

{@render children({
  markers: markersSlot,
  frame: frameSlot,
  overlay: paused && !phone ? overlaySlot : undefined,
  below: paused && phone ? belowSlot : undefined,
})}
