<script lang="ts">
  import type { ReviewFile, ReviewPatch } from "./types.ts";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import { m } from "@reintersect/copy/messages";
  import { FileTypeIcon } from "@reintersect/ui/file-type-icon";
  import { cn } from "@reintersect/ui/utils";
  import ReviewLineCounts from "./ReviewLineCounts.svelte";
  import { directoryName, fileName } from "./reviewFiles";

  interface Props {
    file: ReviewFile;
    patch: ReviewPatch | undefined;
    collapsed: boolean;
    onToggle: () => void;
  }

  const { file, patch, collapsed, onToggle }: Props = $props();

  const NOTES: Readonly<Record<Exclude<ReviewPatch["kind"], "ready">, () => string>> = {
    loading: () => m.agents_review_file_loading(),
    binary: () => m.agents_review_file_binary(),
    empty: () => m.agents_review_file_no_content(),
    tooLarge: () => m.agents_review_file_too_large(),
    notStored: () => m.agents_review_file_not_stored(),
    failed: () => m.agents_review_file_failed(),
  };

  const directory = $derived(directoryName(file.path));
  const note = $derived.by(() => {
    if (patch === undefined) return NOTES.loading();

    return patch.kind === "ready" ? undefined : NOTES[patch.kind]();
  });
</script>

<div
  class="flex h-9 items-center gap-1.5 border-b border-border/60 bg-background pl-1 pr-3 font-sans"
  data-review-file={file.path}
>
  <button
    type="button"
    class="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40"
    aria-expanded={note === undefined ? !collapsed : undefined}
    aria-label={collapsed
      ? m.agents_review_file_expand({ path: file.path })
      : m.agents_review_file_collapse({ path: file.path })}
    disabled={note !== undefined}
    onclick={onToggle}
  >
    <ChevronRight
      class={cn(
        "size-3.5 transition-transform motion-reduce:transition-none",
        !collapsed && "rotate-90",
      )}
    />
  </button>
  <FileTypeIcon fileName={file.path} size={14} class="shrink-0" />
  <span class="flex min-w-0 flex-1 items-baseline font-mono text-xs" title={file.path}>
    {#if file.previousPath && file.previousPath !== file.path}
      <span class="min-w-0 truncate text-muted-foreground">{file.previousPath}</span>
      <span class="shrink-0 px-1 text-muted-foreground" aria-hidden="true">→</span>
    {:else if directory}
      <span class="min-w-0 truncate text-muted-foreground">{directory}/</span>
    {/if}
    <span class="shrink-0 font-medium text-foreground">{fileName(file.path)}</span>
  </span>
  {#if note !== undefined}
    <span class="shrink-0 text-xs text-muted-foreground" data-review-file-note>{note}</span>
  {/if}
  <ReviewLineCounts additions={file.additions} deletions={file.deletions} class="text-xs" />
</div>
