<script lang="ts">
  import type { KlipyGif } from "$lib/gifs/types";
  import { m } from "@reintersect/copy/messages";
  import { Button, ScrollArea, Skeleton } from "@reintersect/ui";
  import { EmojiSearch } from "@reintersect/ui/emojiPicker";
  import { Virtualizer, type VirtualizerHandle } from "virtua/svelte";

  interface Props {
    search?: string;
    items: readonly KlipyGif[];
    loading?: boolean;
    failed?: boolean;
    unavailable?: boolean;
    hasMore?: boolean;
    loadingMore?: boolean;
    onRetry: () => void;
    onMore: () => void;
    onPick: (gif: KlipyGif) => void;
  }

  let {
    search = $bindable(""),
    items,
    loading = false,
    failed = false,
    unavailable = false,
    hasMore = false,
    loadingMore = false,
    onRetry,
    onMore,
    onPick,
  }: Props = $props();

  let scrollAreaRoot = $state<HTMLElement | null>(null);
  let listContent = $state<HTMLElement | null>(null);
  let virtualizerInstance = $state<unknown>();
  const virtualizer = $derived(virtualizerInstance as VirtualizerHandle | undefined);
  const scrollViewport = $derived(
    scrollAreaRoot?.querySelector<HTMLElement>("[data-scroll-area-viewport]") ?? undefined,
  );
  const rows = $derived(
    Array.from({ length: Math.ceil(items.length / 2) }, (_, index) =>
      items.slice(index * 2, index * 2 + 2),
    ),
  );

  const loadMoreNearEnd = (handle: VirtualizerHandle, offset = handle.getScrollOffset()) => {
    if (unavailable || loading || loadingMore || failed || !hasMore) return;

    const viewportSize = scrollViewport?.clientHeight ?? handle.getViewportSize();
    if (viewportSize === 0) return;

    const overflowing = (scrollViewport?.scrollHeight ?? 0) > viewportSize;
    const leavesGap = (listContent?.offsetHeight ?? 0) < viewportSize - 1;
    if (!(overflowing || leavesGap)) return;

    const remaining = handle.getScrollSize() - offset - viewportSize;
    if (remaining <= viewportSize) onMore();
  };

  const handleScroll = (offset: number) => {
    const handle = virtualizer;
    if (handle) loadMoreNearEnd(handle, offset);
  };

  $effect(() => {
    items.length;
    const handle = virtualizer;
    if (unavailable || loading || loadingMore || failed || !hasMore) return;
    if (items.length === 0) {
      onMore();
      return;
    }
    if (!handle) return;

    const frame = requestAnimationFrame(() => loadMoreNearEnd(handle));
    return () => cancelAnimationFrame(frame);
  });

  $effect(() => {
    const viewport = scrollViewport;
    const handle = virtualizer;
    if (!(viewport && handle)) return;

    const observer = new ResizeObserver(() => loadMoreNearEnd(handle));
    observer.observe(viewport);
    return () => observer.disconnect();
  });
</script>

<div class="flex h-[22.25rem] max-h-full min-h-0 flex-auto flex-col">
  <div class="shrink-0">
    <EmojiSearch bind:value={search} placeholder={m.editor_gifs_search()} />
  </div>
  <ScrollArea.Root bind:ref={scrollAreaRoot} class="min-h-0 flex-1" type="auto">
    <div bind:this={listContent} class="px-3 pb-3" aria-busy={loading || loadingMore}>
      {#if unavailable}
        <p class="py-8 text-center text-sm text-muted-foreground" role="status">
          {m.editor_gifs_unavailable()}
        </p>
      {:else if loading}
        <div class="grid grid-cols-2 gap-1.5" role="status" aria-label={m.editor_gifs_loading()}>
          {#each Array.from({ length: 6 }, (_, i) => i) as i (i)}
            <Skeleton class="aspect-[4/3] rounded" />
          {/each}
        </div>
      {:else}
        {#if items.length > 0}
          <Virtualizer
            bind:this={virtualizerInstance}
            data={rows}
            bufferSize={300}
            getKey={(row: readonly KlipyGif[], index: number) => `${row[0]?.id ?? "empty"}-${index}`}
            scrollRef={scrollViewport}
            onscroll={handleScroll}
          >
            {#snippet children(row: readonly KlipyGif[], rowIndex: number)}
              <div class="grid grid-cols-2 gap-1.5 pb-1.5">
                {#each row as gif, columnIndex (`${gif.id}-${rowIndex * 2 + columnIndex}`)}
                  <button
                    type="button"
                    class="group relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring focus-visible:-outline-offset-2"
                    aria-label={m.editor_gifs_insert({ title: gif.title })}
                    onclick={() => onPick(gif)}
                  >
                    <img
                      src={gif.file.sm.gif.url}
                      alt={gif.title}
                      width={gif.file.sm.gif.width}
                      height={gif.file.sm.gif.height}
                      loading="eager"
                      class="size-full object-cover transition-opacity motion-reduce:transition-none group-hover:opacity-80"
                    >
                  </button>
                {/each}
              </div>
            {/snippet}
          </Virtualizer>
        {:else if !failed}
          <p class="py-8 text-center text-sm text-muted-foreground" role="status">
            {m.editor_gifs_empty()}
          </p>
        {/if}
        {#if failed}
          <div class="flex flex-col items-center gap-2 py-4" role="alert">
            <p class="text-sm text-muted-foreground">{m.editor_gifs_error()}</p>
            <Button variant="outline" size="sm" onclick={onRetry}
              >{m.common_actions_try_again()}</Button
            >
          </div>
        {:else if loadingMore}
          <p class="py-3 text-center text-sm text-muted-foreground" role="status">
            {m.editor_gifs_loading()}
          </p>
        {/if}
      {/if}
    </div>
  </ScrollArea.Root>
</div>
