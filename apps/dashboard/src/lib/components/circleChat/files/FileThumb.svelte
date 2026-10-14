<script lang="ts">
  import type { MessageAttachmentView } from "$lib/components/agents/model";
  import { attachmentThumbUrl } from "@reintersect/tiptap-svelte";
  import { FileTypeIcon } from "@reintersect/ui/file-type-icon";

  interface Props {
    view: MessageAttachmentView;
  }

  const { view }: Props = $props();

  const thumb = $derived(
    view.downloadable && (view.renderedPageCount ?? 0) > 0
      ? attachmentThumbUrl({ fileUploadId: view.fileUploadId, title: view.fileName })
      : null,
  );

  let failed = $state<string | null>(null);
</script>

<span
  class="relative flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted/50"
  aria-hidden="true"
  data-file-thumb=""
>
  <FileTypeIcon fileName={view.fileName} mimeType={view.mimeType} size={20} />

  {#if thumb !== null && failed !== thumb}
    <img
      src={thumb}
      alt=""
      loading="lazy"
      decoding="async"
      draggable="false"
      class="absolute inset-0 size-full object-cover object-top outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
      onerror={() => (failed = thumb)}
    >
  {/if}
</span>
