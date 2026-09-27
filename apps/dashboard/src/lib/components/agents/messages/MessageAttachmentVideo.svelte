<script lang="ts">
  import type { MessageAttachmentView } from "$lib/components/agents/model";
  import { VideoAssetPlayer } from "@reintersect/tiptap-svelte";
  import { attachmentAspectRatio } from "$lib/components/agents/model/messageAttachmentViews";

  interface Props {
    view: MessageAttachmentView;
    class?: string;
  }

  const { view, class: className }: Props = $props();

  const aspectRatio = $derived(attachmentAspectRatio(view));
</script>

<VideoAssetPlayer
  fileUploadId={view.fileUploadId}
  title={view.fileName}
  {aspectRatio}
  surface="agent_chat"
  class={className}
/>
