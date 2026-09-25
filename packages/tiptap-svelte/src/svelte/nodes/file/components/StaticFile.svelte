<script lang="ts">
  import type { Component } from "svelte";
  import Download from "@lucide/svelte/icons/download";
  import FileText from "@lucide/svelte/icons/file-text";
  import Link2 from "@lucide/svelte/icons/link-2";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn } from "@reintersect/ui";
  import { formatFileSize } from "#svelte/nodes/file/utils.ts";

  interface Props {
    id?: string | null;
    title?: string | null;
    size?: number | null;
    type?: string | null;
    file?: string | null;
  }

  const { id, title = m.editor_file_default_title(), size = 0, type, file }: Props = $props();

  const fileSize = $derived(formatFileSize(size ?? 0));
</script>

{#snippet inertAction(Icon: Component<{ class?: string }>)}
  <Button
    variant="ghost"
    tabindex={-1}
    aria-hidden="true"
    class="flex h-7 w-7 flex-row rounded-none bg-transparent p-0 text-muted-foreground"
  >
    <Icon class="size-4" />
  </Button>
{/snippet}

<div class="relative w-full max-w-md p-2 leading-none">
  <file
    hidden
    data-id={id}
    data-title={title}
    data-size={size}
    data-type={type}
    data-file={file}
  ></file>
  <div
    contenteditable="false"
    data-rei-copy-ignore
    class={cn(
      "flex items-center gap-3 rounded-lg border border-border bg-muted/50 px-3 py-2",
    )}
  >
    <FileText class="file-icon size-4 shrink-0 text-muted-foreground" />
    <div class="flex min-w-0 flex-1 flex-col items-start gap-0.5">
      <div class="file-name w-full truncate text-left text-sm">{title}</div>
      <div class="file-size text-xs text-muted-foreground">{fileSize}</div>
    </div>

    <div class="ml-auto flex shrink-0 flex-row gap-1 pl-2">
      {@render inertAction(Download)}
      {#if !!id}
        {@render inertAction(Link2)}
      {/if}
    </div>
  </div>
</div>
