<script lang="ts">
  import type { ReviewFile, ReviewFileStatus } from "./types.ts";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import MessageSquareText from "@lucide/svelte/icons/message-square-text";
  import Search from "@lucide/svelte/icons/search";
  import { m } from "@reintersect/copy/messages";
  import { FileTypeIcon } from "@reintersect/ui/file-type-icon";
  import { cn } from "@reintersect/ui/utils";
  import { RunesVirtualizer } from "@reintersect/zero-virtual-list";
  import { SvelteSet } from "svelte/reactivity";
  import { filterReviewFiles, flattenReviewTree, reviewTree } from "./reviewFiles";

  interface Props {
    files: ReadonlyArray<ReviewFile>;
    activePath: string | undefined;
    commentCounts: ReadonlyMap<string, number>;
    query: string;
    onQueryChange: (query: string) => void;
    onSelect: (file: ReviewFile) => void;
  }

  const { files, activePath, commentCounts, query, onQueryChange, onSelect }: Props = $props();

  const STATUS_CLASS: Readonly<Record<ReviewFileStatus, string>> = {
    added:
      "border-emerald-600/70 text-emerald-600 dark:border-emerald-400/70 dark:text-emerald-400",
    deleted: "border-red-600/70 text-red-600 dark:border-red-400/70 dark:text-red-400",
    modified: "border-amber-600/70 text-amber-600 dark:border-amber-400/70 dark:text-amber-400",
    renamed: "border-sky-600/70 text-sky-600 dark:border-sky-400/70 dark:text-sky-400",
  };

  const STATUS_GLYPH: Readonly<Record<ReviewFileStatus, string>> = {
    added: "+",
    deleted: "−",
    modified: "•",
    renamed: "→",
  };

  const STATUS_LABEL: Readonly<Record<ReviewFileStatus, () => string>> = {
    added: () => m.agents_review_status_added(),
    deleted: () => m.agents_review_status_deleted(),
    modified: () => m.agents_review_status_modified(),
    renamed: () => m.agents_review_status_renamed(),
  };

  const ROW_HEIGHT_PX = 28;
  const OVERSCAN = 12;

  const closed = new SvelteSet<string>();

  let scroller = $state<HTMLElement>();

  const rows = $derived(flattenReviewTree(reviewTree(filterReviewFiles(files, query)), closed));

  const virtualizer = new RunesVirtualizer<HTMLElement, HTMLLIElement>(() => {
    const element = scroller;
    const current = rows;

    if (element === undefined) return null;

    return {
      count: current.length,
      getScrollElement: () => element,
      estimateSize: () => ROW_HEIGHT_PX,
      getItemKey: (index: number) => current[index]?.key ?? index,
      overscan: OVERSCAN,
    };
  });
</script>

<div class="flex h-full min-h-0 flex-col" data-review-tree>
  <div class="shrink-0 p-2">
    <label
      class="flex h-8 items-center gap-2 rounded-md border border-border bg-background px-2.5 text-muted-foreground focus-within:ring-2 focus-within:ring-ring"
    >
      <Search class="size-3.5 shrink-0" aria-hidden="true" />
      <input
        type="search"
        value={query}
        aria-label={m.agents_review_filter_label()}
        placeholder={m.agents_review_filter_placeholder()}
        class="min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground md:text-[13px]"
        oninput={(event) => onQueryChange(event.currentTarget.value)}
      >
    </label>
  </div>

  <nav
    bind:this={scroller}
    class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-1 pb-3"
    aria-label={m.agents_review_tree_label()}
  >
    {#if rows.length === 0}
      <p class="px-3 py-2 text-[13px] text-muted-foreground">{m.agents_review_filter_empty()}</p>
    {/if}
    <ul class="relative" style:height="{virtualizer.totalSize}px">
      {#each virtualizer.items as item (item.key)}
        {@const row = rows[item.index]}
        {#if row !== undefined}
          <li
            class="absolute inset-x-0"
            style:top="{item.start}px"
            style:height="{ROW_HEIGHT_PX}px"
          >
            {#if row.node.kind === "directory"}
              {@const directory = row.node}
              {@const open = !closed.has(directory.key)}
              <button
                type="button"
                aria-expanded={open}
                class="flex h-7 w-full min-w-0 items-center gap-1 rounded-md pr-2 text-left text-[13px] text-foreground hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                style:padding-left="{row.depth * 12 + 4}px"
                onclick={() => (open ? closed.add(directory.key) : closed.delete(directory.key))}
              >
                <ChevronRight
                  class={cn(
                    "size-3.5 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none",
                    open && "rotate-90",
                  )}
                  aria-hidden="true"
                />
                <span class="min-w-0 truncate">{directory.name}</span>
              </button>
            {:else}
              {@const file = row.node.file}
              {@const active = file.path === activePath}
              {@const comments = commentCounts.get(file.path) ?? 0}
              <button
                type="button"
                aria-current={active ? "true" : undefined}
                class={cn(
                  "flex h-7 w-full min-w-0 items-center gap-1.5 rounded-md pr-2 text-left text-[13px] text-muted-foreground hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active && "bg-muted/60 text-foreground",
                )}
                style:padding-left="{row.depth * 12 + 22}px"
                title={file.path}
                data-review-tree-file={file.path}
                onclick={() => onSelect(file)}
              >
                <FileTypeIcon fileName={file.path} size={14} class="shrink-0" />
                <span class="min-w-0 flex-1 truncate">{row.node.name}</span>
                {#if comments > 0}
                  <span class="flex shrink-0 items-center gap-0.5 text-xs text-muted-foreground">
                    <MessageSquareText class="size-3" aria-hidden="true" />
                    <span aria-hidden="true">{comments}</span>
                    <span class="sr-only"
                      >{m.agents_review_tree_comment_count({ count: comments })}</span
                    >
                  </span>
                {/if}
                <span
                  class={cn(
                    "grid size-4 shrink-0 place-items-center rounded-[4px] border text-[10px] font-semibold leading-none",
                    STATUS_CLASS[file.status],
                  )}
                  title={STATUS_LABEL[file.status]()}
                >
                  <span aria-hidden="true">{STATUS_GLYPH[file.status]}</span>
                  <span class="sr-only">{STATUS_LABEL[file.status]()}</span>
                </span>
              </button>
            {/if}
          </li>
        {/if}
      {/each}
    </ul>
  </nav>
</div>
