<script lang="ts" module>
  import type { ComponentProps } from "svelte";
  import type { VideoMarker } from "./types.ts";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import * as Tooltip from "#lib/components/ui/tooltip/index.js";
  import VideoPauseOverlay from "./VideoPauseOverlay.svelte";
  import VideoReactionMarkers from "./VideoReactionMarkers.svelte";
  import VideoSurface from "./VideoSurface.svelte";
  import { VideoController } from "./videoController.svelte.ts";

  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };
  const MUX_DEMO_PLAYBACK_ID = "DS00Spx1CV902MCtPj5WknGlR102V5HFkDe";
  const PUBLIC_TOKENS = { playback: "", thumbnail: "", storyboard: "" };
  const SAMPLE_FILE_SRC =
    "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4";
  const BLURHASH = "LEHV6nWB2yk8pyo0adR*.7kCMdnj";
  const MARKERS: ReadonlyArray<VideoMarker> = [
    { id: "m1", emoji: "❤️", timeMs: 4000, actorName: "Ada Lovelace", actorImage: null, own: false },
    {
      id: "m2",
      emoji: "👀",
      timeMs: 11_000,
      actorName: "Grace Hopper",
      actorImage: null,
      own: true,
    },
    {
      id: "m3",
      emoji: "🎉",
      timeMs: 11_200,
      actorName: "Alan Turing",
      actorImage: null,
      own: false,
    },
  ];

  const posterUrl = (width: number, height: number) =>
    `data:image/svg+xml;utf8,${encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="#3f3f46"/><circle cx="${width / 2}" cy="${height / 2}" r="${Math.min(width, height) / 5}" fill="#a1a1aa"/></svg>`,
    )}`;

  const { Story } = defineMeta({
    title: "Video/VideoSurface",
    component: VideoSurface,
    tags: ["autodocs"],
  });

  type SurfaceArgs = Omit<ComponentProps<typeof VideoSurface>, "controller" | "title">;
</script>

<script lang="ts">
  const controller = new VideoController();
  let log = $state("Nothing yet");
</script>

{#snippet surface(args: SurfaceArgs)}
  <Tooltip.Provider>
    <div class="flex max-w-[720px] flex-col gap-3">
      <VideoSurface title="Onboarding walkthrough" {controller} {...args} />
      <span class="text-[13px] text-muted-foreground">{log}</span>
    </div>
  </Tooltip.Provider>
{/snippet}

{#snippet momentRow()}
  <VideoPauseOverlay
    variant="overlay"
    timeMs={controller.currentTimeMs}
    activeEmojis={new Set<string>()}
    onReplyAt={() => {
      log = "Reply at the playhead";
    }}
    onReact={(emoji) => {
      log = `Reacted with ${emoji}`;
    }}
  />
{/snippet}

{#snippet reactionMarkers()}
  <VideoReactionMarkers markers={MARKERS} durationMs={controller.durationMs} />
{/snippet}

{#snippet caption()}
  <p class="text-[13px] text-muted-foreground">Rendered under the panel by the below snippet.</p>
{/snippet}

<Story name="Pending" asChild>{@render surface({ phase: "pending", aspectRatio: 16 / 9 })}</Story>

<Story name="Uploading" asChild>
  {@render surface({ phase: "uploading", aspectRatio: 16 / 9 })}
</Story>

<Story name="Preparing with a blurhash" asChild>
  {@render surface({ phase: "preparing", aspectRatio: 16 / 9, blurhash: BLURHASH })}
</Story>

<Story name="Preparing with a poster" asChild>
  {@render surface({ phase: "preparing", aspectRatio: 16 / 9, posterUrl: posterUrl(1280, 720) })}
</Story>

<Story name="Ready (public Mux demo playback id, empty tokens)" asChild>
  {@render surface({
    phase: "ready",
    aspectRatio: 16 / 9,
    playbackId: MUX_DEMO_PLAYBACK_ID,
    tokens: PUBLIC_TOKENS,
    below: caption,
  })}
</Story>

<Story name="Ready with the moment row and reaction markers (public Mux demo playback id)" asChild>
  {@render surface({
    phase: "ready",
    aspectRatio: 16 / 9,
    playbackId: MUX_DEMO_PLAYBACK_ID,
    tokens: PUBLIC_TOKENS,
    overlay: momentRow,
    markers: reactionMarkers,
  })}
</Story>

<Story name="Ready starting at 0:30 (public Mux demo playback id)" asChild>
  {@render surface({
    phase: "ready",
    aspectRatio: 16 / 9,
    playbackId: MUX_DEMO_PLAYBACK_ID,
    tokens: PUBLIC_TOKENS,
    startAtMs: 30_000,
  })}
</Story>

<Story name="Plain file (public sample MP4)" asChild>
  {@render surface({
    phase: "ready",
    aspectRatio: 16 / 9,
    src: SAMPLE_FILE_SRC,
    posterUrl: posterUrl(1280, 720),
  })}
</Story>

<Story name="Plain file starting at 0:02 (public sample MP4)" asChild>
  {@render surface({ phase: "ready", aspectRatio: 16 / 9, src: SAMPLE_FILE_SRC, startAtMs: 2000 })}
</Story>

<Story name="Phone plain file (public sample MP4)" globals={PHONE_VIEWPORT} asChild>
  {@render surface({ phase: "ready", aspectRatio: 16 / 9, src: SAMPLE_FILE_SRC, phone: true })}
</Story>

<Story name="Ready while tokens are still loading" asChild>
  {@render surface({ phase: "ready", aspectRatio: 16 / 9, posterUrl: posterUrl(1280, 720) })}
</Story>

<Story
  name="Errored with remove"
  asChild
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Remove" }));
    await expect(canvas.getByText("Removed")).toBeInTheDocument();
  }}
>
  {@render surface({
    phase: "errored",
    aspectRatio: 16 / 9,
    canRemove: true,
    onRemove: () => {
      log = "Removed";
    },
  })}
</Story>

<Story name="Unavailable" asChild>
  {@render surface({ phase: "unavailable", aspectRatio: 16 / 9 })}
</Story>

<Story name="Portrait 9:16 preparing" asChild>
  {@render surface({ phase: "preparing", aspectRatio: 9 / 16, posterUrl: posterUrl(720, 1280) })}
</Story>

<Story name="Portrait 9:16 ready (public Mux demo playback id)" asChild>
  {@render surface({
    phase: "ready",
    aspectRatio: 9 / 16,
    playbackId: MUX_DEMO_PLAYBACK_ID,
    tokens: PUBLIC_TOKENS,
  })}
</Story>

<Story name="Phone ready (public Mux demo playback id)" globals={PHONE_VIEWPORT} asChild>
  {@render surface({
    phase: "ready",
    aspectRatio: 16 / 9,
    playbackId: MUX_DEMO_PLAYBACK_ID,
    tokens: PUBLIC_TOKENS,
    phone: true,
    below: caption,
  })}
</Story>

<Story name="Phone uploading" globals={PHONE_VIEWPORT} asChild>
  {@render surface({ phase: "uploading", aspectRatio: 16 / 9, phone: true })}
</Story>
