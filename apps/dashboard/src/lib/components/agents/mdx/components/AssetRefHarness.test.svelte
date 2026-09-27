<script lang="ts">
  import type { FilePreviewAnalytics } from "@reintersect/ui/file-preview";
  import type { ImageGallery } from "@reintersect/ui/image-gallery";
  import type { MessageAttachment } from "$lib/components/agents/model";
  import { setFilePreviewAnalytics } from "@reintersect/ui/file-preview";
  import { provideGalleryDirectory } from "@reintersect/ui/image-gallery";
  import { untrack } from "svelte";
  import Harness from "$lib/components/agents/mdx/AgentMdxHarness.test.svelte";

  interface Props {
    content: string;
    attachments?: readonly MessageAttachment[];
    gallery?: ImageGallery;
    analytics?: FilePreviewAnalytics;
  }

  const { content, attachments, gallery, analytics }: Props = $props();

  untrack(() => {
    const directory = provideGalleryDirectory();
    if (gallery !== undefined) directory.join(gallery);
    if (analytics !== undefined) setFilePreviewAnalytics(analytics);
  });
</script>

<Harness {content} {attachments} />
