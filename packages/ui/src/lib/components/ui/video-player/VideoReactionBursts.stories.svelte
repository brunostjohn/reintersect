<script lang="ts" module>
  import type { VideoMarker, VideoReactionEmojiResolver } from "./types.ts";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import VideoReactionBursts from "./VideoReactionBursts.svelte";
  import VideoReactionBurstsPlayground from "./VideoReactionBurstsPlayground.svelte";

  const { Story } = defineMeta({
    title: "VideoPlayer/VideoReactionBursts",
    component: VideoReactionBursts,
    tags: ["autodocs"],
  });

  const DURATION_MS = 60_000;
  const EMOJIS = ["❤️", "👍", "😂", "🎉", "👀"];

  const marker = (index: number, timeMs: number, emoji?: string): VideoMarker => ({
    id: `marker-${index}`,
    emoji: emoji ?? EMOJIS[index % EMOJIS.length] ?? "❤️",
    timeMs,
    actorName: `Person ${index}`,
    actorImage: null,
    own: false,
  });

  const swatch = (fill: string) =>
    `data:image/svg+xml,${encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect x="3" y="3" width="26" height="26" rx="6" fill="${fill}"/></svg>`,
    )}`;

  const resolveCustom: VideoReactionEmojiResolver = (reactionKey) =>
    reactionKey === "custom:emoji_shipit"
      ? { kind: "image", name: "shipit", src: swatch("#16a34a"), muted: false }
      : { kind: "unicode", value: reactionKey };

  const LIVE_TIMES_MS = [
    1500, 3200, 3400, 6000, 9800, 12_000, 12_300, 12_500, 18_000, 22_400, 27_000, 31_000, 31_200,
    38_500, 44_000, 49_600, 53_000, 57_500,
  ];

  const live = LIVE_TIMES_MS.map((timeMs, index) =>
    marker(index, timeMs, index === 7 ? "custom:emoji_shipit" : undefined),
  );
  const pileUp = Array.from({ length: 6 }, (_, index) => marker(index, 5000));
</script>

<Story name="Live playback" asChild>
  <VideoReactionBurstsPlayground
    markers={live}
    durationMs={DURATION_MS}
    autoplay
    resolveEmoji={resolveCustom}
  />
</Story>

<Story name="Same-second pile-up" asChild>
  <VideoReactionBurstsPlayground
    markers={pileUp}
    durationMs={DURATION_MS}
    startAtMs={4000}
    autoplay
  />
</Story>

<Story name="Paused" asChild>
  <VideoReactionBurstsPlayground markers={live} durationMs={DURATION_MS} startAtMs={12_000} />
</Story>

<Story name="Fire on demand" asChild>
  <VideoReactionBurstsPlayground markers={[]} durationMs={DURATION_MS} fireEmojis={EMOJIS} />
</Story>
