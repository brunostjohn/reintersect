<script lang="ts">
  import { BlobatarAvatar, cn } from "@reintersect/ui";

  interface Props {
    conversationId: string;
    animated?: boolean;
    class?: string;
  }

  const { conversationId, animated = false, class: className }: Props = $props();
</script>

<BlobatarAvatar
  id={conversationId}
  animate={animated ? "always" : "hover"}
  class={cn(
    "[@media(hover:hover)]:group-hover/agent:[&_.mo-root]:[--mo-amp:1] [@media(hover:hover)]:group-hover/agent:[--blobatar-play:running]",
    className,
  )}
/>
