<script lang="ts">
  import { BlobatarAvatar, cn } from "@reintersect/ui";

  interface Props {
    conversationId: string;
    isGenerating: boolean;
    class?: string;
  }

  const { conversationId, isGenerating, class: className }: Props = $props();
</script>

<BlobatarAvatar
  id={conversationId}
  animate={isGenerating ? "always" : "hover"}
  class={cn("[@media(hover:hover)]:group-hover/agent:[&_.mo-root]:[--mo-amp:1]", className)}
/>
