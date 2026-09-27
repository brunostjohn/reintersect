<script lang="ts">
  import type { GalleryDocumentMeta } from "@reintersect/ui/image-gallery";
  import DownloadIcon from "@lucide/svelte/icons/download";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { GalleryOpenOriginal } from "@reintersect/ui/image-gallery";
  import { useAttachmentDownload } from "$lib/components/agents/messages/useAttachmentDownload.svelte";

  interface Props {
    document: GalleryDocumentMeta;
  }

  const { document }: Props = $props();

  const { download } = useAttachmentDownload();
</script>

{#if document.openUrl}
  <GalleryOpenOriginal href={document.openUrl} />
{/if}
<Button
  variant="ghost"
  size="icon"
  class="text-muted-foreground hover:text-foreground size-11 [&_svg]:size-5"
  aria-label={m.common_actions_download_file({ fileName: document.fileName })}
  title={m.agents_gallery_download()}
  onclick={() => void download({ id: document.fileId })}
>
  <DownloadIcon aria-hidden="true" />
</Button>
