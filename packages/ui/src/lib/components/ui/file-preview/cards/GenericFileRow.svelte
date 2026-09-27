<script lang="ts">
  import type { Snippet } from "svelte";
  import { formatFileSize } from "#lib/components/ui/file-preview/formatFileSize.js";
  import { FileTypeIcon, FileTypeTag } from "#lib/components/ui/file-type-icon/index.js";
  import { cn } from "#lib/utils.js";

  interface Props {
    fileName: string;
    mimeType?: string;
    size: number;
    actions?: Snippet;
    class?: string;
  }

  const { fileName, mimeType, size, actions, class: className }: Props = $props();
</script>

<div
  class={cn(
    "border-border/70 bg-muted/45 flex w-full max-w-md items-center gap-2.5 rounded-xl border px-2.5 py-2",
    className,
  )}
>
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
    <span class="text-muted-foreground truncate text-[11px] leading-4">{formatFileSize(size)}</span>
  </span>
  {#if actions}
    <span class="flex shrink-0 items-center gap-1">{@render actions()}</span>
  {/if}
</div>
