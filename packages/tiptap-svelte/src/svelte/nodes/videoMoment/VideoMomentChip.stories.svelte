<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import StaticVideoMoment from "./StaticVideoMoment.svelte";
  import VideoMomentChip from "./VideoMomentChip.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/Video Moment Chip",
    component: VideoMomentChip,
    parameters: { layout: "fullscreen" },
  });

  const MOUNTED_ASSET_ID = "video-mounted";
  const NAVIGATES_ASSET_ID = "video-elsewhere";
  const UNAVAILABLE_ASSET_ID = "video-deleted";
  const VIDEO_PLAYER_REGISTRY_KEY = Symbol.for("@reintersect/tiptap/video-player-registry");
</script>

<script lang="ts">
  import type { VideoAdapter, VideoPlayerRegistry } from "#svelte/nodes/video/index.ts";
  import type { VideoRegistrySeekOptions } from "#svelte/nodes/video/types.ts";
  import { type Snippet, setContext } from "svelte";
  import { Toaster } from "svelte-sonner";
  import { setVideoAdapter } from "#svelte/nodes/video/index.ts";

  let log = $state<ReadonlyArray<string>>([]);

  const record = (entry: string) => {
    log = [...log, entry];
  };

  const registry = {
    has: (assetId: string) => assetId === MOUNTED_ASSET_ID,
    seekTo: (assetId: string, ms: number, { play = true, source }: VideoRegistrySeekOptions) => {
      record(`seekTo ${assetId} ${ms}ms play=${play} source=${source}`);
      return true;
    },
  } satisfies Pick<VideoPlayerRegistry, "has" | "seekTo">;

  const adapter: VideoAdapter = {
    playbackQueryOptions: (fileUploadId) => ({
      queryKey: ["story-video-playback", fileUploadId],
      enabled: false,
    }),
    transcriptQueryOptions: (fileUploadId) => ({
      queryKey: ["story-video-transcript", fileUploadId],
      enabled: false,
    }),
    imageResolver: () => undefined,
    openMoment: ({ assetId, timeMs }) => {
      record(`openMoment ${assetId} ${timeMs}ms`);
      return Promise.resolve(assetId === UNAVAILABLE_ASSET_ID ? "unavailable" : "navigated");
    },
    onOutcome: (outcome) => record(`${outcome.event} ${JSON.stringify(outcome)}`),
  };

  setContext(VIDEO_PLAYER_REGISTRY_KEY, registry);
  setVideoAdapter(adapter);
</script>

{#snippet sentence(chip: Snippet)}
  <p class="max-w-[60ch] text-sm leading-7 text-foreground">
    The pricing walkthrough covers it, jump to {@render chip()} for the part about seats.
  </p>
{/snippet}

{#snippet themed(chip: Snippet)}
  <div class="grid grid-cols-1 lg:grid-cols-2">
    <div class="bg-background p-8">{@render sentence(chip)}</div>
    <div class="dark bg-background p-8">{@render sentence(chip)}</div>
  </div>
  <ol class="px-8 pb-8 font-mono text-xs text-muted-foreground">
    {#each log as entry, index (index)}
      <li>{entry}</li>
    {/each}
  </ol>
  <Toaster />
{/snippet}

{#snippet editorSelection(chip: Snippet)}
  <div class="tiptapEditor">
    <div class="ProseMirror-focused">{@render themed(chip)}</div>
  </div>
{/snippet}

<Story name="Player mounted">
  <div>
    {#snippet chip()}
      <VideoMomentChip assetId={MOUNTED_ASSET_ID} timeMs={42_000} label="Seat pricing" />
    {/snippet}
    {@render themed(chip)}
  </div>
</Story>

<Story name="Navigates">
  <div>
    {#snippet chip()}
      <VideoMomentChip assetId={NAVIGATES_ASSET_ID} timeMs={83_000} label="Why annual plans" />
    {/snippet}
    {@render themed(chip)}
  </div>
</Story>

<Story name="Unavailable">
  <div>
    {#snippet chip()}
      <VideoMomentChip assetId={UNAVAILABLE_ASSET_ID} timeMs={3_725_000} label="" />
    {/snippet}
    {@render themed(chip)}
  </div>
</Story>

<Story name="Selected in editor">
  <div>
    {#snippet chip()}
      <VideoMomentChip
        assetId={MOUNTED_ASSET_ID}
        timeMs={42_000}
        label="A much longer label that has to truncate"
        selected
      />
    {/snippet}
    {@render editorSelection(chip)}
  </div>
</Story>

<Story name="In composer without the player">
  <div>
    {#snippet chip()}
      <VideoMomentChip
        assetId={NAVIGATES_ASSET_ID}
        timeMs={83_000}
        label="Why annual plans"
        onPlayerMissing={() => record("select chip node")}
      />
    {/snippet}
    {@render editorSelection(chip)}
  </div>
</Story>

<Story name="Static">
  <div>
    {#snippet chip()}
      <StaticVideoMoment assetId={MOUNTED_ASSET_ID} timeMs={42_000} label="Seat pricing" />
    {/snippet}
    {@render themed(chip)}
  </div>
</Story>
