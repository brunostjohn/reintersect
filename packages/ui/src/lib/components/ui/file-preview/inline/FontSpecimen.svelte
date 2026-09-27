<script lang="ts">
  import type { Snippet } from "svelte";
  import type { FontPreview } from "#lib/components/ui/file-preview/loaders/font.js";
  import type {
    FilePreviewFile,
    FilePreviewSource,
  } from "#lib/components/ui/file-preview/types.js";
  import { m } from "@reintersect/copy/messages";
  import { Array, Effect, Exit, Option, Scope } from "effect";
  import { onDestroy, untrack } from "svelte";
  import { Button } from "#lib/components/ui/button/index.js";
  import { formatFileSize } from "#lib/components/ui/file-preview/formatFileSize.js";
  import {
    AUTO_LOAD_MAX_BYTES,
    CLICK_LOAD_MAX_BYTES,
  } from "#lib/components/ui/file-preview/limits.js";
  import { loadBytes } from "#lib/components/ui/file-preview/loaders/byteCache.js";
  import { loadFont } from "#lib/components/ui/file-preview/loaders/font.js";
  import { PreviewLoader } from "#lib/components/ui/file-preview/previewLoader.svelte.js";
  import { FileTypeIcon, FileTypeTag } from "#lib/components/ui/file-type-icon/index.js";
  import { Slider } from "#lib/components/ui/slider/index.js";
  import { cn } from "#lib/utils.js";

  interface Props {
    file: FilePreviewFile;
    live: boolean;
    source: FilePreviewSource;
    actions?: Snippet;
    class?: string;
  }

  const { file, live, source, actions, class: className }: Props = $props();

  const PANGRAM = m.ui_file_preview_font_pangram();
  const ALPHABET = ["ABCDEFGHIJKLMNOPQRSTUVWXYZ", "abcdefghijklmnopqrstuvwxyz", "0123456789"];

  const scope = Effect.runSync(Scope.make());

  const loader = new PreviewLoader<FontPreview>({
    key: untrack(() => `font:${file.urls.inline}`),
    kind: "font",
    size: () => file.size,
    maxAutoBytes: AUTO_LOAD_MAX_BYTES,
    live: () => live,
    source: untrack(() => source),
    peek: () => undefined,
    load: () =>
      loadBytes(file.urls, { maxBytes: CLICK_LOAD_MAX_BYTES }).pipe(
        Effect.flatMap(({ bytes }) => loadFont({ bytes, id: file.id })),
        Scope.extend(scope),
      ),
  });

  let sample = $state(PANGRAM);
  let weight = $state<number>();

  const font = $derived(loader.state.status === "ready" ? loader.state.value : undefined);
  const weightAxis = $derived(
    font &&
      Option.getOrUndefined(Array.findFirst(font.variationAxes, (axis) => axis.tag === "wght")),
  );
  const currentWeight = $derived(weight ?? weightAxis?.default);

  onDestroy(() => Effect.runFork(Scope.close(scope, Exit.void)));
</script>

<div
  class={cn(
    "border-border/70 bg-muted/45 flex w-full max-w-xl flex-col overflow-hidden rounded-xl border",
    !font && "min-h-48",
    className,
  )}
  {@attach loader.viewport}
>
  <div class="flex items-center gap-2.5 px-2.5 py-2">
    <span class="bg-background/70 grid size-10 shrink-0 place-items-center rounded-lg">
      <FileTypeIcon fileName={file.fileName} mimeType={file.mimeType} size={20} />
    </span>
    <span class="flex min-w-0 flex-1 flex-col gap-px">
      <span class="flex min-w-0 items-center">
        <span class="truncate text-[13px] leading-[18px] font-medium" title={file.fileName}>
          {font ? `${font.familyName} ${font.subfamilyName}` : file.fileName}
        </span>
        <FileTypeTag fileName={file.fileName} mimeType={file.mimeType} class="ml-1.5" />
      </span>
      <span class="text-muted-foreground truncate text-[11px] leading-4">
        {`${file.fileName} · ${formatFileSize(file.size)}`}
      </span>
    </span>
    {#if actions}
      <span class="flex shrink-0 items-center gap-1">{@render actions()}</span>
    {/if}
  </div>

  {#if font}
    <div
      class="border-border/70 bg-background/40 flex flex-col gap-2 border-t px-3 py-2.5"
      style:font-family={`"${font.family}", sans-serif`}
      style:font-variation-settings={currentWeight === undefined
        ? undefined
        : `"wght" ${currentWeight}`}
    >
      <p class="text-[12.5px] leading-[18px] break-all">
        {#each ALPHABET as line (line)}
          <span class="block">{line}</span>
        {/each}
      </p>
      <p class="truncate text-[16px] leading-snug">{PANGRAM}</p>
      <p class="truncate text-[22px] leading-tight">{PANGRAM}</p>
      <p class="truncate text-[28px] leading-tight">{PANGRAM}</p>
      <input
        bind:value={sample}
        aria-label={m.ui_file_preview_font_sample_text()}
        class="focus-visible:ring-ring w-full rounded-md bg-transparent py-0.5 text-[16px] leading-snug outline-none focus-visible:ring-2"
      >
    </div>

    {#if weightAxis}
      <div class="border-border/70 flex items-center gap-3 border-t px-3 py-2 text-[12px]">
        <span class="text-muted-foreground shrink-0">{m.ui_file_preview_font_weight()}</span>
        <Slider
          type="single"
          min={weightAxis.min}
          max={weightAxis.max}
          step={1}
          bind:value={() => currentWeight ?? weightAxis.default, (next) => (weight = next)}
          aria-label={m.ui_file_preview_font_weight_slider()}
        />
        <span class="w-10 shrink-0 text-right tabular-nums">{Math.round(currentWeight ?? 0)}</span>
      </div>
    {/if}
  {:else if loader.state.status === "too-large"}
    <div class="grid flex-1 place-items-center">
      <Button size="sm" variant="secondary" onclick={() => loader.request("click")}>
        {m.ui_file_preview_load()}
      </Button>
    </div>
  {:else if loader.state.status === "failed"}
    <div class="text-muted-foreground grid flex-1 place-items-center text-[12px]">
      {m.ui_file_preview_unavailable()}
    </div>
  {/if}
</div>
