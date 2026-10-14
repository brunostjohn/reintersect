<script lang="ts">
  import type { FilesFeed } from "./filesFeed.svelte";
  import type { FilesType } from "./filesModel";
  import { m } from "@reintersect/copy/messages";
  import { cn, Separator } from "@reintersect/ui";
  import {
    CIRCLE_FILES_PAGE_SIZE,
    CIRCLE_LINKS_PAGE_SIZE,
    getCircleChatFilesPageQuery,
    getCircleChatLinksPageQuery,
  } from "@reintersect/zero";
  import { usePrefetch } from "@reintersect/zero-svelte";
  import { AgentConversationSearchInput } from "$lib/components/agents/search";
  import { HorizontalOverflow } from "$lib/components/circleChat/board/horizontalOverflow.svelte";
  import {
    VIEW_SEARCH_CLASS,
    viewPillClass,
  } from "$lib/components/circleChat/primitives/viewControls";
  import { INTENT_PREFETCH_TTL, usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";
  import FilesGroupMenu from "./FilesGroupMenu.svelte";
  import { FILES_TYPES, filesQueryType } from "./filesModel";

  interface Props {
    files: FilesFeed;
  }

  const { files }: Props = $props();

  const overflow = new HorizontalOverflow();
  const typeIntents: Readonly<Record<FilesType, ReturnType<typeof usePrefetchIntent>>> = {
    all: usePrefetchIntent(),
    media: usePrefetchIntent(),
    links: usePrefetchIntent(),
    pdf: usePrefetchIntent(),
    doc: usePrefetchIntent(),
    sheet: usePrefetchIntent(),
    slides: usePrefetchIntent(),
    other: usePrefetchIntent(),
  };
  const intentType = $derived(
    FILES_TYPES.find((type) => type !== files.type && typeIntents[type].active),
  );

  usePrefetch(() => ({
    queries:
      intentType === undefined || intentType === "links"
        ? undefined
        : getCircleChatFilesPageQuery({
            ...files.fileArgs,
            type: filesQueryType(intentType),
            dir: "backward",
            limit: CIRCLE_FILES_PAGE_SIZE,
            start: null,
          }),
    ttl: INTENT_PREFETCH_TTL,
  }));
  usePrefetch(() => ({
    queries:
      intentType === "links"
        ? getCircleChatLinksPageQuery({
            ...files.linkArgs,
            dir: "backward",
            limit: CIRCLE_LINKS_PAGE_SIZE,
            start: null,
          })
        : undefined,
    ttl: INTENT_PREFETCH_TTL,
  }));
</script>

<div class="@container/files-toolbar shrink-0 pb-1 pt-2.5" data-files-toolbar="">
  <div
    class="flex flex-col gap-1.5 @[56rem]/files-toolbar:flex-row @[56rem]/files-toolbar:items-center @[56rem]/files-toolbar:gap-2 @[56rem]/files-toolbar:pr-4"
  >
    <fieldset
      aria-label={m.circle_chat_views_files_types_label()}
      class="files-types flex min-w-0 gap-1 overflow-x-auto overscroll-x-contain px-4 py-1 max-md:px-3 @[56rem]/files-toolbar:pr-0"
      data-files-types=""
      data-overflow-start={overflow.start ? "" : undefined}
      data-overflow-end={overflow.end ? "" : undefined}
      {@attach overflow.attach}
    >
      {#each FILES_TYPES as type (type)}
        {@const selected = type === files.type}
        <button
          type="button"
          aria-pressed={selected}
          class={viewPillClass(selected)}
          data-files-type={type}
          onclick={() => files.setType(type)}
          {@attach typeIntents[type].attach}
        >
          {m.circle_chat_views_files_type({ type })}
        </button>
      {/each}
    </fieldset>

    <Separator orientation="vertical" class="hidden h-4 shrink-0 @[56rem]/files-toolbar:block" />

    <div
      class="flex min-w-0 items-center gap-1.5 px-4 max-md:px-3 @[56rem]/files-toolbar:flex-1 @[56rem]/files-toolbar:px-0"
    >
      <FilesGroupMenu grouping={files.grouping} onselect={files.setGrouping} />
      <AgentConversationSearchInput
        bind:value={() => files.search, files.setSearch}
        placeholder={files.type === "links"
          ? m.circle_chat_views_files_links_search_placeholder()
          : m.circle_chat_views_files_search_placeholder()}
        searching={false}
        class={cn(VIEW_SEARCH_CLASS, "ml-auto min-w-40 max-w-xs flex-1")}
      />
    </div>
  </div>
</div>

<style>
  .files-types {
    scrollbar-width: none;
    mask-image: linear-gradient(
      to right,
      transparent,
      #000 var(--files-types-fade-start),
      #000 calc(100% - var(--files-types-fade-end)),
      transparent
    );
    transition:
      --files-types-fade-start 200ms cubic-bezier(0.23, 1, 0.32, 1),
      --files-types-fade-end 200ms cubic-bezier(0.23, 1, 0.32, 1);
  }

  .files-types::-webkit-scrollbar {
    display: none;
  }

  .files-types[data-overflow-start] {
    --files-types-fade-start: 2rem;
  }

  .files-types[data-overflow-end] {
    --files-types-fade-end: 2rem;
  }

  @media (prefers-reduced-motion: reduce) {
    .files-types {
      transition: none;
    }
  }
</style>
