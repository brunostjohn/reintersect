<script lang="ts">
  import type { ViewFileResource } from "@reintersect/connect-svelte/types";
  import { useViewerContent } from "@reintersect/connect-svelte/content";
  import { m } from "@reintersect/copy/messages";
  import { formatFileSize } from "@reintersect/ui/file-preview";
  import { FileTypeIcon } from "@reintersect/ui/file-type-icon";
  import { Array, Option, Record } from "effect";
  import PublicMdxImage from "./PublicMdxImage.svelte";
  import PublicMdxVideo from "./PublicMdxVideo.svelte";

  interface Props {
    fileIds: ReadonlyArray<string>;
    class?: string;
  }

  const { fileIds, class: className }: Props = $props();

  const viewer = useViewerContent();

  const attachments = $derived(
    Array.filterMap(fileIds, (id) =>
      Option.map(Record.get(viewer?.resources.files ?? {}, id), (file) => ({ id, file })),
    ),
  );
  const images = $derived(Array.filter(attachments, ({ file }) => file.kind === "image"));
  const videos = $derived(Array.filter(attachments, ({ file }) => file.kind === "video"));
  const files = $derived(Array.filter(attachments, ({ file }) => file.kind === "file"));

  const downloadHref = (file: ViewFileResource) => {
    const url = new URL(viewer?.resolveUrl(file.url) ?? file.url);

    url.searchParams.set("download", "1");
    return url.href;
  };
</script>

{#if attachments.length > 0}
  <div class={["flex min-w-0 flex-col gap-2 [&_figure]:my-0", className]}>
    {#if images.length > 0}
      <div
        class={[
          "grid items-start gap-2 [&>*]:my-0 [&_.tiptap-image]:overflow-hidden [&_.tiptap-image]:rounded-lg",
          images.length > 1 && "grid-cols-2",
        ]}
      >
        {#each images as { id } (id)}
          <PublicMdxImage props={{ assetId: id }} />
        {/each}
      </div>
    {/if}

    {#each videos as { id } (id)}
      <PublicMdxVideo props={{ assetId: id }} />
    {/each}

    {#each files as { id, file } (id)}
      <a
        href={downloadHref(file)}
        aria-label={m.public_links_viewer_download({ name: file.name })}
        class="flex h-10 min-w-0 items-center gap-2.5 rounded-lg border px-3 text-sm transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <FileTypeIcon fileName={file.name} mimeType={file.mimeType} size={16} />
        <span class="min-w-0 flex-1 truncate font-medium text-foreground">{file.name}</span>
        <span class="shrink-0 text-xs tabular-nums text-muted-foreground">
          {formatFileSize(file.size)}
        </span>
      </a>
    {/each}
  </div>
{/if}
