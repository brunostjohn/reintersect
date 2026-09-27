<script lang="ts">
  import type { FilePreviewAnalytics } from "@reintersect/ui/file-preview";
  import type { ImageGallery } from "@reintersect/ui/image-gallery";
  import { setFilePreviewAnalytics } from "@reintersect/ui/file-preview";
  import { joinGalleryDirectory } from "@reintersect/ui/image-gallery";
  import { untrack } from "svelte";
  import { useAssetDeepLink } from "./useAssetDeepLink.svelte";

  interface Props {
    gallery: ImageGallery;
    analytics: FilePreviewAnalytics;
  }

  const { gallery, analytics }: Props = $props();

  untrack(() => {
    setFilePreviewAnalytics(analytics);
    useAssetDeepLink({ source: "read_only" });
    joinGalleryDirectory(gallery);
  });
</script>
