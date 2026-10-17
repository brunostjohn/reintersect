<script lang="ts">
  import {
    META_CHIP_CLASS,
    META_CHIP_LABEL_CLASS,
    META_CHIP_SIZE_CLASS,
  } from "@reintersect/connect-svelte/metaChip";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { newReplyIndicatorExit } from "$lib/components/teams/postView/newReplyIndicator.svelte";

  interface Props {
    unread: boolean;
  }

  const { unread }: Props = $props();
</script>

{#if unread}
  <span
    out:newReplyIndicatorExit
    class={cn(
      META_CHIP_CLASS,
      META_CHIP_SIZE_CLASS.row,
      "select-none border-transparent bg-primary/10 text-primary",
    )}
  >
    <span class={META_CHIP_LABEL_CLASS}>{m.common_labels_new_badge()}</span>
  </span>
{/if}
