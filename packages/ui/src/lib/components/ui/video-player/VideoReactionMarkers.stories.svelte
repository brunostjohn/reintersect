<script lang="ts" module>
  import type { VideoMarker, VideoReactionEmojiResolver, VideoReactionToggle } from "./types.ts";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import { FLOATING_SURFACE_GLASS_LAYER_CLASS, FLOATING_SURFACE_SHELL_CLASS } from "./glass.ts";
  import VideoReactionMarkers from "./VideoReactionMarkers.svelte";

  const GLASS_BACKDROP_GRADIENT =
    "linear-gradient(to right, #ef4444 0% 16.66%, #22c55e 16.66% 33.33%, #eab308 33.33% 50%, #3b82f6 50% 66.66%, #d946ef 66.66% 83.33%, #06b6d4 83.33% 100%)";

  const { Story } = defineMeta({
    title: "VideoPlayer/VideoReactionMarkers",
    component: VideoReactionMarkers,
    tags: ["autodocs"],
  });

  const DURATION_MS = 120_000;
  const EMOJIS = ["❤️", "👍", "😂", "🎉", "👀"];
  const NAMES = [
    "Ada Lovelace",
    "Grace Hopper",
    "Alan Turing",
    "Katherine Johnson",
    "Linus Pauling",
    "Hedy Lamarr",
  ];

  const marker = (index: number, timeMs: number, own = false): VideoMarker => ({
    id: `marker-${index}`,
    emoji: EMOJIS[index % EMOJIS.length] ?? "❤️",
    timeMs,
    actorName: NAMES[index % NAMES.length] ?? "Ada Lovelace",
    actorImage: null,
    own,
  });

  const swatch = (fill: string) =>
    `data:image/svg+xml,${encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect x="3" y="3" width="26" height="26" rx="6" fill="${fill}"/></svg>`,
    )}`;

  const CUSTOM_EMOJI: Record<string, { name: string; fill: string }> = {
    "custom:emoji_shipit": { name: "shipit", fill: "#16a34a" },
    "custom:emoji_lgtm": { name: "lgtm", fill: "#0ea5e9" },
  };

  const resolveCustom: VideoReactionEmojiResolver = (reactionKey) => {
    const custom = CUSTOM_EMOJI[reactionKey];

    return custom
      ? { kind: "image", name: custom.name, src: swatch(custom.fill), muted: false }
      : { kind: "unicode", value: reactionKey };
  };

  const customMarker = (index: number, timeMs: number, emoji: string): VideoMarker => ({
    ...marker(index, timeMs),
    emoji,
  });

  const sparse = [marker(0, 12_000), marker(1, 42_000), marker(2, 105_000)];
  const merged = Array.from({ length: 30 }, (_, index) =>
    marker(index + 10, 84_000 + index * 160, index === 4),
  );
  const withCustom = [
    customMarker(0, 12_000, "custom:emoji_shipit"),
    marker(1, 42_000),
    customMarker(2, 105_000, "custom:emoji_lgtm"),
    ...Array.from({ length: 6 }, (_, index) =>
      customMarker(index + 3, 70_000 + index * 160, "custom:emoji_shipit"),
    ),
  ];
  const withOwn = [marker(0, 12_000), marker(1, 42_000, true), marker(2, 105_000)];
  const loadingIdentity = [{ ...marker(0, 12_000), actorName: undefined }];
</script>

<script lang="ts">
  let toggles = $state<ReadonlyArray<VideoReactionToggle>>([]);

  const recordToggle = (toggle: VideoReactionToggle) => {
    toggles = [...toggles, toggle];
  };
</script>

{#snippet track(
  markers: ReadonlyArray<VideoMarker>,
  previewTimeMs: number | null,
  phone: boolean,
  resolveEmoji?: VideoReactionEmojiResolver,
)}
  <div class="bg-muted p-4 pb-64 pt-10" style:background-image={GLASS_BACKDROP_GRADIENT}>
    <div
      class={`${FLOATING_SURFACE_SHELL_CLASS} ${FLOATING_SURFACE_GLASS_LAYER_CLASS} flex h-[42px] w-[640px] max-w-full items-center px-1.5 py-1`}
    >
      <div class="relative h-8 flex-1">
        <div
          class="absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-primary/20"
        ></div>
        <VideoReactionMarkers
          {markers}
          durationMs={DURATION_MS}
          {previewTimeMs}
          {phone}
          {resolveEmoji}
          onToggle={recordToggle}
        />
      </div>
    </div>
    <ul class="mt-2 flex flex-col text-[11px] tabular-nums text-muted-foreground">
      {#each toggles as toggle, index (index)}
        <li>{JSON.stringify(toggle)}</li>
      {/each}
    </ul>
  </div>
{/snippet}

<Story name="Empty" asChild>{@render track([], null, false)}</Story>

<Story name="Sparse" asChild>{@render track(sparse, null, false)}</Story>

<Story name="Merged period" asChild>{@render track([...sparse, ...merged], null, false)}</Story>

<Story name="Own highlighted" asChild>{@render track(withOwn, null, false)}</Story>

<Story
  name="Loading actor identity"
  asChild
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.hover(canvas.getByRole("button"));
    const page = within(canvasElement.ownerDocument.body);
    await expect(await page.findByRole("button", { pressed: false })).toBeInTheDocument();
    await expect(canvas.queryByText("Unknown member")).not.toBeInTheDocument();
    await expect(canvasElement.querySelectorAll(".shimmer-block")).toHaveLength(2);
  }}
>
  {@render track(loadingIdentity, null, false)}
</Story>

<Story name="Scrub near marker" asChild>{@render track(sparse, 42_600, false)}</Story>

<Story name="Phone" asChild>{@render track([...sparse, ...merged], null, true)}</Story>

<Story name="Custom emoji" asChild>
  {@render track(withCustom, 12_300, false, resolveCustom)}
</Story>

<Story
  name="Panel open"
  asChild
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.hover(canvas.getByRole("button", { name: /–/ }));
    const page = within(canvasElement.ownerDocument.body);
    await expect(await page.findByRole("button", { pressed: true })).toBeInTheDocument();
  }}
>
  {@render track([...sparse, ...merged], null, false)}
</Story>
