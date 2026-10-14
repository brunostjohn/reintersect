<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Attachment } from "svelte/attachments";
  import Loader2 from "@lucide/svelte/icons/loader-2";
  import { m } from "@reintersect/copy/messages";
  import { BlurhashCanvas } from "#lib/components/ui/blurhash/index.js";
  import { FileTypeIcon, FileTypeTag } from "#lib/components/ui/file-type-icon/index.js";
  import { cn } from "#lib/utils.js";

  interface Props {
    fileName: string;
    mimeType?: string;
    meta: string;
    notice?: string;
    label: string;
    preview?: Snippet;
    actions?: Snippet;
    blurhash?: string | null;
    loading?: boolean;
    disabled?: boolean;
    zoomable?: boolean;
    onopen?: () => void;
    attachment?: Attachment<HTMLElement>;
    class?: string;
  }

  const {
    fileName,
    mimeType,
    meta,
    notice,
    label,
    preview,
    actions,
    blurhash,
    loading = false,
    disabled = false,
    zoomable = false,
    onopen,
    attachment,
    class: className,
  }: Props = $props();
</script>

<div
  class={cn(
    "border-border/70 bg-muted/45 hover:bg-muted/70 relative flex w-40 max-w-full flex-col gap-1.5 rounded-xl border p-1 transition-colors",
    className,
  )}
  data-file-card=""
  data-disabled={disabled ? "" : undefined}
>
  <button
    type="button"
    class={cn(
      "focus-visible:ring-ring absolute inset-0 rounded-xl focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset",
      !disabled && "cursor-pointer",
      zoomable && "cursor-zoom-in",
    )}
    aria-label={label}
    title={fileName}
    {disabled}
    onclickcapture={onopen}
    {@attach attachment}
  ></button>

  <span
    class="bg-background/70 pointer-events-none relative flex aspect-video flex-col items-center justify-center gap-1.5 overflow-hidden rounded-lg outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
    data-file-card-preview=""
  >
    <FileTypeIcon {fileName} {mimeType} size={24} />
    {#if notice}
      <span class="text-muted-foreground text-[11px] leading-4">{notice}</span>
    {/if}
    {#if blurhash}
      <BlurhashCanvas
        hash={blurhash}
        show
        width={16}
        height={10}
        class="absolute inset-0 size-full"
      />
    {/if}
    {#if preview}
      <span class="absolute inset-0 [&>*]:size-full">{@render preview()}</span>
    {/if}
    {#if loading}
      <span
        class="bg-background/60 absolute inset-0 grid place-items-center"
        role="status"
        aria-label={m.ui_file_preview_loading()}
      >
        <Loader2 class="text-muted-foreground size-4 animate-spin" />
      </span>
    {/if}
  </span>

  <span class="pointer-events-none flex min-w-0 flex-col gap-0.5 px-1.5 pb-1">
    <span class="truncate text-[13px] leading-[18px] font-medium">{fileName}</span>
    <span class="text-muted-foreground flex min-w-0 items-center gap-1.5 text-[11px] leading-4">
      <FileTypeTag {fileName} {mimeType} />
      <span class="truncate tabular-nums">{meta}</span>
    </span>
  </span>

  {#if actions}
    <span
      class="bg-background/90 absolute top-2 right-2 flex items-center rounded-full shadow-sm transition-opacity [&>*]:rounded-full"
      data-file-card-actions=""
    >
      {@render actions()}
    </span>
  {/if}
</div>

<style>
  @media (hover: none) {
    [data-file-card]:not([data-disabled]) [data-file-card-actions] {
      display: none;
    }
  }

  @media (hover: hover) and (pointer: fine) {
    [data-file-card]:not([data-disabled]) [data-file-card-actions] {
      opacity: 0;
    }

    [data-file-card]:hover [data-file-card-actions],
    [data-file-card] [data-file-card-actions]:focus-within {
      opacity: 1;
    }
  }
</style>
