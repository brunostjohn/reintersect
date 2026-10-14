<script module lang="ts">
  const RESTING_RUNWAY_PX = 800;
</script>

<script lang="ts">
  import type { CircleChatFileRow } from "@reintersect/zero";
  import type { FilesFeed } from "./filesFeed.svelte";
  import type { JustifiedRow } from "./filesGallery";
  import type { FileItem } from "./filesModel";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { provideFacehashDetail } from "@reintersect/facehash";
  import { CIRCLE_FILES_PAGE_SIZE, getCircleChatFilesPageQuery, queries } from "@reintersect/zero";
  import { Array, Option, pipe } from "effect";
  import { untrack } from "svelte";
  import ViewLoadError from "$lib/components/circleChat/board/ViewLoadError.svelte";
  import { ZeroVirtualList, type ZeroVirtualListController } from "$lib/components/zero";
  import FileRow from "./FileRow.svelte";
  import FilesEmpty from "./FilesEmpty.svelte";
  import FilesHeading from "./FilesHeading.svelte";
  import FilesPinnedHeading from "./FilesPinnedHeading.svelte";
  import FilesSkeleton from "./FilesSkeleton.svelte";
  import { FilesGalleryLayout, FilesSectionsLayout } from "./filesGalleryLayout.svelte";
  import { filesGroupOf, groupStart } from "./filesGroups";
  import { fileItem, fileShared, tileAspect } from "./filesModel";
  import {
    continuesGroup,
    fileEstimate,
    filesItemSize,
    MEDIA_GAP_PX,
    mediaTargetHeight,
    rowEstimates,
  } from "./filesRows";
  import MediaRow from "./MediaRow.svelte";
  import { usePinnedHeading } from "./pinnedHeading.svelte";

  type FileCursor = Pick<CircleChatFileRow, "id" | "createdAt">;

  interface Props {
    files: FilesFeed;
    controller?: ZeroVirtualListController<CircleChatFileRow, FileCursor>;
    getScrollElement: () => HTMLElement | null;
    hrefFor: (postId: string) => string;
    onopen: (item: FileItem) => void;
    ondownload: (fileUploadId: string) => void;
  }

  let {
    files,
    controller = $bindable(),
    getScrollElement,
    hrefFor,
    onopen,
    ondownload,
  }: Props = $props();

  provideFacehashDetail("light");

  let width = $state(0);
  let pinnedHeight = $state(0);
  let retryEpoch = $state(0);

  const itemSize = $derived(filesItemSize(files.type));
  const groupOptions = $derived({ grouping: files.grouping, now: files.now });
  const mediaHeight = $derived(mediaTargetHeight({ width, strip: files.type === "all" }));
  const loaded = $derived(
    Array.map(controller?.loadedRows ?? [], (row) => {
      const item = fileItem(row, files.context);

      return { key: row.id, item, group: filesGroupOf(item, groupOptions) };
    }),
  );
  const itemById = $derived(new Map(Array.map(loaded, ({ key, item }) => [key, item] as const)));
  const galleryItems = $derived(
    Array.map(loaded, ({ key, item, group }) => ({
      key,
      group: group.key,
      aspect: item.type === "media" ? tileAspect(item.view) : null,
    })),
  );
  const layoutInputs = (type: typeof files.type) => ({
    items: files.type === type ? galleryItems : [],
    provenEnd: controller?.provenEnd ?? false,
    width,
    targetHeight: mediaHeight,
    gap: MEDIA_GAP_PX,
  });
  const gallery = new FilesGalleryLayout(() => layoutInputs("media"));
  const sections = new FilesSectionsLayout(() => layoutInputs("all"));
  const hiddenRowKeys = $derived(files.type === "all" ? sections.hidden : undefined);
  const visible = $derived(
    hiddenRowKeys === undefined
      ? loaded
      : Array.filter(loaded, ({ key }) => !hiddenRowKeys.has(key)),
  );
  const estimates = $derived(
    rowEstimates({
      rows: visible,
      provenStart: controller?.provenStart ?? false,
      provenEnd: controller?.provenEnd ?? false,
      sizeOf: (item, spaced) => {
        const section = sections.galleryOf(item.id);
        const own =
          section !== undefined && item.type === "media"
            ? 0
            : fileEstimate({
                item,
                mediaHeight,
                spaced,
                slice: gallery.placementOf(item.id)?.slice,
              });

        return (section?.height ?? 0) + own;
      },
    }),
  );
  const pinned = usePinnedHeading({
    list: () => controller,
    rows: () => visible,
    keyOf: (row: CircleChatFileRow) => row.id,
    height: () => pinnedHeight,
  });
  const pinnedHead = $derived.by(() => {
    const first = files.type === "media" ? controller?.viewportRows?.first : undefined;
    const head = first === undefined ? undefined : gallery.placementOf(first.id)?.row.tiles[0]?.id;

    return head === first?.id ? undefined : head;
  });
  const pinnedRowKeys = $derived(pinnedHead === undefined ? undefined : [pinnedHead]);

  const groupOf = (row: CircleChatFileRow | null | undefined) =>
    row == null ? row : filesGroupOf(fileShared(row, files.context), groupOptions);

  const tilesOf = (row: JustifiedRow) =>
    Array.filterMap(row.tiles, ({ id, width: tileWidth }) =>
      pipe(
        Option.fromNullable(itemById.get(id)),
        Option.map((item) => ({ item, width: tileWidth })),
      ),
    );

  const estimateRowSize = (row: CircleChatFileRow) =>
    untrack(() => estimates.get(row.id)) ?? itemSize;
</script>

<div bind:clientWidth={width} class="flex w-full flex-1 flex-col" data-files-list="">
  <FilesPinnedHeading
    pinned={pinned.current}
    now={files.now}
    {hrefFor}
    bind:height={pinnedHeight}
  />

  <ZeroVirtualList
    bind:controller
    {getScrollElement}
    listContextParams={{ ...files.fileArgs, retryEpoch }}
    getSingleQuery={({ id }) => ({
      query: queries.circleChat.file({ teamId: files.teamId, id }),
      options: { ttl: "1m" },
    })}
    toStartRow={({ id, createdAt }) => ({ id, createdAt })}
    getPageQuery={({ limit, start, dir, inclusive }) => ({
      query: getCircleChatFilesPageQuery({ ...files.fileArgs, dir, limit, start, inclusive }),
      options: { ttl: "1m" },
    })}
    getRowKey={({ id }) => id}
    {hiddenRowKeys}
    {pinnedRowKeys}
    pageSize={CIRCLE_FILES_PAGE_SIZE}
    {itemSize}
    {estimateRowSize}
    overscan={Math.ceil(RESTING_RUNWAY_PX / itemSize)}
  >
    {#snippet children(row, _index, previous, next)}
      {@const item = fileItem(row, files.context)}
      {@const group = filesGroupOf(item, groupOptions)}
      {@const start = groupStart(group, groupOf(previous))}
      {@const section = files.type === "all" ? sections.galleryOf(row.id) : undefined}
      {@const placement =
        files.type === "media" && item.type === "media" ? gallery.placementOf(row.id) : undefined}

      <div data-files-group={group.key}>
        {#if start.starts}
          <div class={start.first ? undefined : "pt-3"}>
            <FilesHeading {group} now={files.now} {hrefFor} />
          </div>
        {/if}

        {#if section !== undefined}
          <div class={section.spaced ? "pb-1" : undefined} data-files-gallery={row.id}>
            {#if section.rows.length === 0}
              <div style:height="{mediaHeight}px"></div>
            {:else}
              <div class="flex flex-col" style:gap="{MEDIA_GAP_PX}px">
                {#each section.rows as galleryRow (galleryRow.tiles[0]?.id)}
                  <MediaRow
                    tiles={tilesOf(galleryRow)}
                    height={Math.round(galleryRow.height)}
                    complete={galleryRow.complete}
                  />
                {/each}
              </div>
            {/if}
          </div>
        {/if}

        {#if placement !== undefined}
          <div class="relative" style:height="{placement.slice}px" data-media-slice={row.id}>
            {#if placement.head}
              <div class="absolute inset-x-0 top-0 z-[1]">
                <MediaRow
                  tiles={tilesOf(placement.row)}
                  height={placement.height}
                  complete={placement.row.complete}
                />
              </div>
            {/if}
          </div>
        {:else if item.type === "media" && section === undefined}
          <div class={continuesGroup(group, groupOf(next)) ? "pb-1" : undefined}>
            <MediaRow
              tiles={[{ item, width: tileAspect(item.view) * mediaHeight }]}
              height={mediaHeight}
              complete={false}
            />
          </div>
        {:else if item.type !== "media"}
          <div class="-mx-2">
            <FileRow
              {item}
              teamSlug={files.teamSlug}
              {hrefFor}
              showSharer={files.grouping !== "person"}
              showPlace={files.grouping !== "conversation"}
              {onopen}
              {ondownload}
            />
          </div>
        {/if}
      </div>
    {/snippet}

    {#snippet listSkeleton()}
      <FilesSkeleton type={files.type} />
    {/snippet}

    {#snippet edgeIndicator()}
      <LoaderCircle class="size-5 animate-spin text-muted-foreground" />
    {/snippet}

    {#snippet empty()}
      <FilesEmpty links={false} filtered={files.filtered} onclear={files.clearFilters} />
    {/snippet}

    {#snippet error(_error)}
      <ViewLoadError
        class="flex-1"
        message={m.circle_chat_views_files_load_failed()}
        onretry={() => (retryEpoch += 1)}
      />
    {/snippet}
  </ZeroVirtualList>
</div>
