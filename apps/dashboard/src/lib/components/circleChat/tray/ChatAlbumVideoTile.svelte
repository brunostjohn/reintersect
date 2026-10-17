<script lang="ts">
  import type { MessageAttachmentView } from "$lib/components/agents/model";
  import { VideoAssetPlayer } from "@reintersect/tiptap-svelte";
  import { cn } from "@reintersect/ui/utils";
  import { attachmentAspectRatio } from "$lib/components/agents/model/messageAttachmentViews";
  import { useVideoMediaArming } from "./videoMediaArming.svelte";

  interface Props {
    view: MessageAttachmentView;
    class?: string;
  }

  const { view, class: className }: Props = $props();

  const arming = useVideoMediaArming();
</script>

<div
  class={cn("relative overflow-hidden bg-muted/45", className)}
  data-album-tile="video"
  {@attach arming.attach}
>
  <VideoAssetPlayer
    fileUploadId={view.fileUploadId}
    title={view.fileName}
    aspectRatio={attachmentAspectRatio(view)}
    surface="reply"
    deferMedia={!arming.armed}
    class="size-full"
  />
</div>
