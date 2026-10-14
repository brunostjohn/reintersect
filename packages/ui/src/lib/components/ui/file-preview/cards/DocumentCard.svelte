<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Attachment } from "svelte/attachments";
  import type { FilePreviewVariant, PreviewState } from "#lib/components/ui/file-preview/types.js";
  import Loader2 from "@lucide/svelte/icons/loader-2";
  import { m } from "@reintersect/copy/messages";
  import { BlurhashCanvas } from "#lib/components/ui/blurhash/index.js";
  import { Button } from "#lib/components/ui/button/index.js";
  import { formatFileSize } from "#lib/components/ui/file-preview/formatFileSize.js";
  import { FileTypeIcon, FileTypeTag } from "#lib/components/ui/file-type-icon/index.js";
  import { cn } from "#lib/utils.js";
  import FileCard from "./FileCard.svelte";

  interface Props {
    fileName: string;
    mimeType?: string;
    kindLabel: string;
    size: number;
    pageCount?: number;
    state: PreviewState<unknown>["status"];
    interactive: boolean;
    snapshot: Snippet;
    actions?: Snippet;
    onopen: () => void;
    onpreview: () => void;
    attachment?: Attachment<HTMLElement>;
    blurhash?: string | null;
    sizing?: "fill" | "content";
    variant?: FilePreviewVariant;
    class?: string;
  }

  const {
    fileName,
    mimeType,
    kindLabel,
    size,
    pageCount,
    state,
    interactive,
    snapshot,
    actions,
    onopen,
    onpreview,
    attachment,
    blurhash,
    sizing = "fill",
    variant = "card",
    class: className,
  }: Props = $props();

  const pageLabel = $derived(
    pageCount === undefined ? undefined : m.ui_file_preview_page_count({ count: pageCount }),
  );
  const meta = $derived([kindLabel, formatFileSize(size), pageLabel].filter(Boolean).join(" · "));
  const openable = $derived(interactive && state === "ready");
  const contentSized = $derived(sizing === "content" && state === "ready");
  const tileMeta = $derived([formatFileSize(size), pageLabel].filter(Boolean).join(" · "));
  const tileDisabled = $derived(!interactive || state === "loading" || state === "failed");

  const openTile = () => {
    if (openable) return onopen();
    if (state === "idle" || state === "too-large") onpreview();
  };
</script>

{#if variant === "preview"}
  <FileCard
    {fileName}
    {mimeType}
    meta={formatFileSize(size)}
    notice={state === "failed" ? m.ui_file_preview_unavailable() : undefined}
    label={m.ui_file_preview_open_file({ fileName })}
    preview={snapshot}
    {actions}
    blurhash={state === "ready" ? null : blurhash}
    loading={state === "loading"}
    disabled={tileDisabled}
    zoomable={openable}
    onopen={openTile}
    {attachment}
    class={className}
  />
{:else if variant === "tile"}
  <div
    class={cn(
      "group/file-tile border-border/70 bg-muted/45 hover:bg-muted/70 relative flex h-16 w-56 max-w-full items-center gap-2.5 overflow-hidden rounded-xl border px-3 transition-colors",
      className,
    )}
  >
    <button
      type="button"
      class={cn(
        "focus-visible:ring-ring absolute inset-0 rounded-xl focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset",
        openable && "cursor-zoom-in",
      )}
      aria-label={m.ui_file_preview_open_file({ fileName })}
      disabled={tileDisabled}
      onclickcapture={openTile}
      {@attach attachment}
    ></button>

    <span
      class="bg-background/70 pointer-events-none relative grid size-9 shrink-0 place-items-center overflow-hidden rounded-lg outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
    >
      <FileTypeIcon {fileName} {mimeType} size={16} />
      {#if blurhash && state !== "ready"}
        <BlurhashCanvas
          hash={blurhash}
          show
          width={9}
          height={9}
          class="absolute inset-0 size-full"
        />
      {/if}
      <span class="absolute inset-0 [&>*]:size-full">{@render snapshot()}</span>
      {#if state === "loading"}
        <span class="bg-background/60 absolute inset-0 grid place-items-center" role="status">
          <Loader2 class="text-muted-foreground size-3.5 animate-spin" />
        </span>
      {/if}
    </span>

    <span class="pointer-events-none flex min-w-0 flex-1 flex-col gap-px">
      <span class="flex min-w-0 items-center">
        <span class="truncate text-[13px] leading-[18px] font-medium" title={fileName}
          >{fileName}</span
        >
        <FileTypeTag {fileName} {mimeType} class="ml-1.5" />
      </span>
      <span class="text-muted-foreground truncate text-[11px] leading-4">
        {state === "failed" ? m.ui_file_preview_unavailable() : tileMeta}
      </span>
    </span>

    {#if actions}
      <span class="relative flex shrink-0 items-center"> {@render actions()} </span>
    {/if}
  </div>
{:else}
  <div
    class={cn(
    "border-border/70 bg-muted/45 flex w-full max-w-md flex-col overflow-hidden rounded-xl border [container-type:inline-size]",
    className,
  )}
  >
    <div class="flex items-center gap-2.5 px-2.5 py-2">
      <span class="bg-background/70 grid size-10 shrink-0 place-items-center rounded-lg">
        <FileTypeIcon {fileName} {mimeType} size={20} />
      </span>
      <span class="flex min-w-0 flex-1 flex-col gap-px">
        <span class="flex min-w-0 items-center">
          <span class="truncate text-[13px] leading-[18px] font-medium" title={fileName}
            >{fileName}</span
          >
          <FileTypeTag {fileName} {mimeType} class="ml-1.5" />
        </span>
        <span class="text-muted-foreground truncate text-[11px] leading-4">{meta}</span>
      </span>
      {#if actions}
        <span class="flex shrink-0 items-center gap-1">{@render actions()}</span>
      {/if}
    </div>

    <div
      class={cn(
      "border-border/70 bg-background/40 relative overflow-hidden border-t",
      !contentSized && "aspect-[3/2]",
    )}
    >
      {#if blurhash}
        <BlurhashCanvas
          hash={blurhash}
          show
          width={32}
          height={21}
          class="absolute inset-0 size-full"
        />
      {/if}

      <button
        type="button"
        class={cn(
        "focus-visible:ring-ring overflow-hidden focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset",
        contentSized ? "relative block max-h-[calc(100cqw*2/3)] w-full" : "absolute inset-0 size-full",
        openable && "cursor-zoom-in",
      )}
        aria-label={m.ui_file_preview_open_file({ fileName })}
        disabled={!openable}
        onclickcapture={() => {
        if (openable) onopen();
      }}
        {@attach attachment}
      >
        {@render snapshot()}
      </button>

      {#if state === "loading"}
        <span
          class="pointer-events-none absolute inset-0 grid place-items-center"
          role="status"
          aria-label={m.ui_file_preview_loading()}
        >
          <Loader2 class="text-muted-foreground size-5 animate-spin" />
        </span>
      {:else if state === "too-large"}
        <span class="absolute inset-0 grid place-items-center">
          <Button size="sm" variant="secondary" onclick={onpreview}
            >{m.ui_file_preview_load()}</Button
          >
        </span>
      {:else if state === "failed"}
        <span
          class="text-muted-foreground pointer-events-none absolute inset-0 grid place-items-center text-[12px]"
        >
          {m.ui_file_preview_unavailable()}
        </span>
      {/if}
    </div>
  </div>
{/if}
