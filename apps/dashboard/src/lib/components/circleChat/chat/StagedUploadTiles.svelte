<script module lang="ts">
  import type { AlbumShape } from "$lib/components/circleChat/tray/trayLayout";

  const GRID_CLASS: Record<Exclude<AlbumShape, "single">, string> = {
    pair: "grid-cols-2 aspect-[2/1]",
    trio: "grid-cols-2 grid-rows-2 aspect-[3/2]",
    quad: "grid-cols-2 grid-rows-2 aspect-[3/2]",
  };

  const FLAT_BAR_COUNT = 48;

  const QUIET_BAR = 0.12;

  const QUEUED_PROGRESS_PERCENT = 4;
</script>

<script lang="ts">
  import type { StagedUpload, StagedUploads } from "@reintersect/database/browser";
  import type { StagedTileUpload } from "$lib/components/chatSurface/staged/types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { cn, syncShimmerPhase } from "@reintersect/ui";
  import { FileCard, formatFileSize } from "@reintersect/ui/file-preview";
  import { formatClock } from "@reintersect/voice";
  import { Array } from "effect";
  import {
    albumLayout,
    singleAspect,
    singleWidth,
    videoFrameWidth,
  } from "$lib/components/circleChat/tray/trayLayout";

  interface Props {
    uploads: StagedUploads;
    uploadOf: (localId: string) => StagedTileUpload | undefined;
    spinning?: boolean;
    faded?: boolean;
    reserveSummary?: boolean;
    class?: string;
  }

  const {
    uploads,
    uploadOf,
    spinning = true,
    faded = false,
    reserveSummary = false,
    class: className,
  }: Props = $props();

  let naturalSize = $state<{ width: number; height: number }>();

  const voices = $derived(Array.filter(uploads, ({ kind }) => kind === "voice"));
  const images = $derived(Array.filter(uploads, ({ kind }) => kind === "image"));
  const videos = $derived(Array.filter(uploads, ({ kind }) => kind === "video"));
  const files = $derived(Array.filter(uploads, ({ kind }) => kind === "file"));
  const album = $derived(albumLayout(images.length));
  const [firstImage] = $derived(images);
  const singleView = $derived(naturalSize ?? {});
  const trayShown = $derived(images.length + videos.length + files.length > 0);

  const barsOf = ({ peaks }: StagedUpload) =>
    peaks !== undefined && peaks.length > 0
      ? Array.map(peaks, (peak) => Math.max(QUIET_BAR, peak))
      : Array.makeBy(FLAT_BAR_COUNT, () => QUIET_BAR);

  const barPercent = ({ status, progress }: StagedTileUpload) => {
    if (status === "uploaded") return 100;
    if (progress === null) return null;

    return Math.max(QUEUED_PROGRESS_PERCENT, progress);
  };

  const tileLabel = ({ fileName }: StagedUpload) =>
    spinning ? m.circle_chat_composer_attachment_uploading_title({ fileName }) : fileName;

  const measureImage = ({ currentTarget }: Event) => {
    if (!(currentTarget instanceof HTMLImageElement)) return;

    naturalSize = { width: currentTarget.naturalWidth, height: currentTarget.naturalHeight };
  };
</script>

{#snippet spinner(className?: string)}
  {#if spinning}
    <LoaderCircle
      class={cn("size-4 animate-spin text-muted-foreground motion-reduce:animate-none", className)}
      aria-hidden="true"
    />
  {/if}
{/snippet}

{#snippet progressBar(local: StagedTileUpload | undefined)}
  {#if spinning && local !== undefined && local.status !== "failed"}
    {@const percent = barPercent(local)}

    <span aria-hidden="true" class="absolute inset-x-0 bottom-0 h-0.5 bg-border/70">
      {#if percent === null}
        <span
          class="shimmer-block block h-full w-full bg-primary/50"
          {@attach syncShimmerPhase}
        ></span>
      {:else}
        <span class="block h-full bg-primary transition-[width]" style:width="{percent}%"></span>
      {/if}
    </span>
  {/if}
{/snippet}

{#snippet imageTile(upload: StagedUpload, tileClass: string, measure: boolean)}
  {@const local = uploadOf(upload.localId)}

  <div
    class={cn("relative grid place-items-center overflow-hidden bg-muted/45", tileClass)}
    title={tileLabel(upload)}
    data-staged-upload={upload.kind}
  >
    {#if local?.previewUrl}
      <img
        class="absolute inset-0 size-full object-cover opacity-60"
        src={local.previewUrl}
        alt=""
        draggable="false"
        onload={measure ? measureImage : undefined}
      >
    {/if}
    {#if spinning}
      <span class="relative grid size-8 place-items-center rounded-full bg-background/85 shadow-sm">
        {@render spinner()}
      </span>
    {/if}
    {@render progressBar(local)}
  </div>
{/snippet}

{#each voices as upload (upload.localId)}
  <div
    class={cn("flex w-full max-w-md flex-col", faded && "opacity-60", className)}
    data-staged-upload="voice"
  >
    <div
      class="flex h-11 w-full items-center gap-2 rounded-xl border border-border/70 bg-muted/45 py-1.5 pr-2 pl-1.5"
      title={tileLabel(upload)}
    >
      <span class="grid size-8 shrink-0 place-items-center rounded-full bg-background shadow-sm">
        {@render spinner("size-3.5")}
      </span>
      <span
        class="relative h-6 min-w-0 flex-1 overflow-hidden rounded-sm text-muted-foreground/45"
        aria-hidden="true"
      >
        <span class="absolute inset-0 flex items-center justify-between gap-px sm:gap-[2px]">
          {#each barsOf(upload) as peak, index (index)}
            <span
              class="h-full min-w-px max-w-[3px] flex-1 rounded-full bg-current"
              style:transform="scaleY({peak})"
            ></span>
          {/each}
        </span>
      </span>
      <span
        class="min-w-9 shrink-0 text-right text-[11px] text-muted-foreground tabular-nums"
        aria-hidden="true"
      >
        {formatClock(upload.durationMs ?? 0)}
      </span>
    </div>
    {#if reserveSummary}
      <div class="h-9" aria-hidden="true" data-staged-summary-slot=""></div>
    {/if}
  </div>
{/each}

{#if trayShown}
  <div
    class={cn(
      "@container/tray flex w-full max-w-md flex-col items-start gap-1.5",
      faded && "opacity-60",
      className,
    )}
    data-staged-tray=""
  >
    {#if album.shape === "single" && firstImage}
      <div
        class="isolate overflow-hidden rounded-xl border border-border/70 bg-border/70 bg-clip-padding"
        style:aspect-ratio={singleAspect(singleView)}
        style:width={singleWidth(singleView)}
      >
        {@render imageTile(firstImage, "size-full", true)}
      </div>
    {:else if album.shape !== "single" && images.length > 1}
      <div
        class={cn(
          "isolate grid w-full gap-0.5 overflow-hidden rounded-xl border border-border/70 bg-border/70 bg-clip-padding",
          GRID_CLASS[album.shape],
        )}
      >
        {#each images.slice(0, album.visible) as upload, index (upload.localId)}
          {@render imageTile(
            upload,
            cn("size-full min-h-0", album.shape === "trio" && index === 0 && "row-span-2"),
            false,
          )}
        {/each}
      </div>
    {/if}

    {#each videos as upload (upload.localId)}
      {@const local = uploadOf(upload.localId)}

      <div
        class="relative grid aspect-video w-full place-items-center overflow-hidden rounded-xl border border-border/70 bg-muted/45"
        style:max-width={videoFrameWidth({})}
        title={tileLabel(upload)}
        data-staged-upload="video"
      >
        {#if local?.posterUrl}
          <img
            class="absolute inset-0 size-full object-cover opacity-60"
            src={local.posterUrl}
            alt=""
            draggable="false"
          >
        {/if}
        {#if spinning}
          <span
            class="relative grid size-10 place-items-center rounded-full bg-background/85 shadow-sm"
          >
            {@render spinner()}
          </span>
        {/if}
        {@render progressBar(local)}
      </div>
    {/each}

    {#if files.length > 0}
      <ul class="grid w-full grid-cols-2 gap-1.5 @[26rem]/tray:grid-cols-3">
        {#each files as upload (upload.localId)}
          {@const local = uploadOf(upload.localId)}

          <li class="relative min-w-0 [&>*]:w-full" data-staged-upload="file">
            <FileCard
              fileName={upload.fileName}
              mimeType={upload.mimeType}
              meta={formatFileSize(upload.size)}
              label={tileLabel(upload)}
              loading={spinning}
              disabled
            />
            <span
              class="pointer-events-none absolute inset-0 overflow-hidden rounded-xl"
              data-staged-progress=""
            >
              {@render progressBar(local)}
            </span>
          </li>
        {/each}
      </ul>
    {/if}
  </div>
{/if}
