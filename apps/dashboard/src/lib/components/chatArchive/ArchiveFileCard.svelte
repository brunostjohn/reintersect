<script module lang="ts">
  import { m } from "@reintersect/copy/messages";

  const KILOBYTE = 1024;
  const MEGABYTE = KILOBYTE * 1024;
  const SIZE_FORMAT = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

  const formatSize = (bytes: number) => {
    if (bytes < KILOBYTE) return m.chat_archive_file_size_bytes({ size: bytes });
    if (bytes < MEGABYTE) {
      return m.chat_archive_file_size_kb({ size: SIZE_FORMAT.format(bytes / KILOBYTE) });
    }

    return m.chat_archive_file_size_mb({ size: SIZE_FORMAT.format(bytes / MEGABYTE) });
  };
</script>

<script lang="ts">
  import type { ChatImportProvider } from "$lib/components/chatImport/types";
  import type { ArchiveFile } from "./archiveGrouping";
  import Download from "@lucide/svelte/icons/download";
  import ExternalLink from "@lucide/svelte/icons/external-link";
  import FileIcon from "@lucide/svelte/icons/file";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import {
    attachmentThumbSrcSet,
    attachmentThumbUrl,
    attachmentViewerUrl,
  } from "@reintersect/tiptap-svelte";
  import { createMutation } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { toast } from "svelte-sonner";
  import { APIClient, eq } from "$lib/effect";

  interface Props {
    file: ArchiveFile;
    provider: ChatImportProvider;
  }

  const { file, provider }: Props = $props();

  const download = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["downloadFile"],
      mutationFn: Effect.fnUntraced(function* (key: string) {
        const client = yield* APIClient;
        return yield* client.Files.download({ path: { id: key }, urlParams: {} });
      }),
    }),
  );

  let failedImageUrl = $state<string>();
  let imageWidth = $state(0);

  const isImage = $derived(file.mimetype.startsWith("image/"));
  const imageUrl = $derived(
    file.fileUploadId !== null && isImage
      ? attachmentThumbUrl({ fileUploadId: file.fileUploadId, title: file.name })
      : undefined,
  );
  const imageSrcset = $derived(
    file.fileUploadId !== null && isImage
      ? attachmentThumbSrcSet({ fileUploadId: file.fileUploadId, title: file.name })
      : undefined,
  );
  const viewerUrl = $derived(
    file.fileUploadId === null
      ? undefined
      : attachmentViewerUrl({ fileUploadId: file.fileUploadId, title: file.name }),
  );
  const hostedImageUrl = $derived(imageUrl === failedImageUrl ? undefined : imageUrl);
  const hostedFileId = $derived(
    file.fileUploadId !== null && hostedImageUrl === undefined ? file.fileUploadId : undefined,
  );
  const sourceUrl = $derived(file.permalink ?? undefined);
  const detail = $derived(
    sourceUrl === undefined
      ? m.chat_archive_file_detail_unavailable({ size: formatSize(file.sizeBytes), provider })
      : m.chat_archive_file_detail_open({ size: formatSize(file.sizeBytes), provider }),
  );

  const startDownload = (fileUploadId: string) =>
    download.mutate(fileUploadId, {
      onSuccess: ({ url, fileName }) => {
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = fileName;
        anchor.click();
      },
      onError: () => {
        toast.error(m.chat_archive_file_download_failed());
      },
    });
</script>

{#if hostedImageUrl}
  <a
    href={viewerUrl}
    target="_blank"
    rel="noreferrer"
    class="block h-48 w-fit max-w-full overflow-hidden rounded-xl border border-border/70 bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
  >
    <img
      src={hostedImageUrl}
      srcset={imageSrcset}
      sizes={`${imageWidth || 768}px`}
      bind:clientWidth={imageWidth}
      alt={file.name}
      loading="lazy"
      class="h-full w-auto max-w-full object-cover"
      onerror={() => (failedImageUrl = hostedImageUrl)}
    >
  </a>
{:else if hostedFileId}
  <button
    type="button"
    class="flex h-12 w-full max-w-sm items-center gap-3 rounded-xl border border-border/70 px-3 text-left text-[13px] transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
    disabled={download.isPending}
    aria-label={m.common_actions_download_file({ fileName: file.name })}
    onclick={() => startDownload(hostedFileId)}
  >
    <FileIcon class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    <span class="flex min-w-0 flex-1 flex-col">
      <span class="truncate font-medium leading-5">{file.name}</span>
      <span class="truncate text-[11px] leading-4 text-muted-foreground">
        {m.chat_archive_file_detail_download({ size: formatSize(file.sizeBytes) })}
      </span>
    </span>
    {#if download.isPending}
      <LoaderCircle
        class="size-3.5 shrink-0 animate-spin text-muted-foreground"
        aria-hidden="true"
      />
    {:else}
      <Download class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
    {/if}
  </button>
{:else}
  <svelte:element
    this={sourceUrl === undefined ? "div" : "a"}
    href={sourceUrl}
    target={sourceUrl === undefined ? undefined : "_blank"}
    rel={sourceUrl === undefined ? undefined : "noreferrer"}
    class="group flex h-12 w-full max-w-sm items-center gap-3 rounded-xl border border-border/70 px-3 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&[href]]:hover:bg-muted/50"
  >
    <FileIcon class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    <span class="flex min-w-0 flex-1 flex-col">
      <span class="truncate font-medium leading-5">{file.name}</span>
      <span class="truncate text-[11px] leading-4 text-muted-foreground">{detail}</span>
    </span>
    {#if sourceUrl !== undefined}
      <ExternalLink class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
    {/if}
  </svelte:element>
{/if}
