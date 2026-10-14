<script lang="ts">
  import type { CircleChatFileRow, CircleChatLinkRow } from "@reintersect/zero";
  import type { ZeroVirtualListController } from "$lib/components/zero";
  import type { FilesFeed, FilesLoadState } from "./filesFeed.svelte";
  import type { FileItem } from "./filesModel";
  import { m } from "@reintersect/copy/messages";
  import { SvelteSet } from "svelte/reactivity";
  import { page } from "$app/state";
  import { ImageGallery } from "$lib/components/agents/mdx/lightbox";
  import { paneHref } from "$lib/components/circleChat/pane/paneUrls";
  import { useTrayDownload } from "$lib/components/circleChat/tray/trayDownload.svelte";
  import FilePreviewDialog from "./FilePreviewDialog.svelte";
  import FilesList from "./FilesList.svelte";
  import FilesToolbar from "./FilesToolbar.svelte";
  import LinksList from "./LinksList.svelte";
  import LinksListMenu from "./LinksListMenu.svelte";
  import { provideLinksListMenu } from "./linksMenu.svelte";

  interface Props {
    files: FilesFeed;
    teamSlug: string;
  }

  interface ListState {
    readonly total: number;
    readonly complete: boolean;
    readonly error: unknown;
  }

  const { files, teamSlug }: Props = $props();

  const { download } = useTrayDownload();

  provideLinksListMenu();

  let scroller = $state<HTMLDivElement | null>(null);
  let previewing = $state<FileItem | null>(null);
  let previewOpen = $state(false);
  let fileList =
    $state.raw<
      ZeroVirtualListController<CircleChatFileRow, Pick<CircleChatFileRow, "id" | "createdAt">>
    >();
  let linkList =
    $state.raw<
      ZeroVirtualListController<CircleChatLinkRow, Pick<CircleChatLinkRow, "id" | "createdAt">>
    >();

  const expandedLinks = new SvelteSet<string>();

  const links = $derived(files.type === "links");
  const list = $derived<ListState | undefined>(links ? linkList : fileList);
  const loadState = $derived.by((): FilesLoadState => {
    if (list === undefined) return "loading";
    if (list.total > 0) return "ready";
    if (list.error !== undefined) return "error";
    if (!list.complete) return "loading";

    return files.filtered ? "noMatch" : "empty";
  });

  const hrefFor = (postId: string) =>
    paneHref({ url: page.url, teamSlug, postId, canonical: false });

  const preview = (item: FileItem) => {
    previewing = item;
    previewOpen = true;
  };

  const toggleLink = (linkId: string) => {
    if (expandedLinks.has(linkId)) expandedLinks.delete(linkId);
    else expandedLinks.add(linkId);
  };
</script>

<section
  aria-label={m.circle_chat_shell_nav_files()}
  class="flex h-full min-h-0 flex-col"
  data-circle-chat-view="files"
  data-files-type={files.type}
  data-files-grouping={files.grouping}
  data-load-state={loadState}
>
  <FilesToolbar {files} />

  <div
    bind:this={scroller}
    class="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-4 pb-6 max-md:px-3"
    data-files-scroller=""
  >
    {#if links}
      <LinksListMenu {teamSlug} {hrefFor}>
        {#snippet children(menuProps)}
          <div {...menuProps} class="flex flex-1 flex-col" data-links-list="">
            <LinksList
              bind:controller={linkList}
              {files}
              expanded={expandedLinks}
              getScrollElement={() => scroller}
              {hrefFor}
              ontoggle={toggleLink}
            />
          </div>
        {/snippet}
      </LinksListMenu>
    {:else}
      <ImageGallery source="circle_chat">
        <FilesList
          bind:controller={fileList}
          {files}
          getScrollElement={() => scroller}
          {hrefFor}
          onopen={preview}
          ondownload={download}
        />

        <FilePreviewDialog
          item={previewing}
          open={previewOpen}
          onclose={() => (previewOpen = false)}
          ondownload={download}
        />
      </ImageGallery>
    {/if}
  </div>
</section>
