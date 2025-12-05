<script lang="ts">
  import type { ThisPostResult } from "@reintersect/backend/zeroSchema";
  import ReplyActionButtonWithTooltip from "./ReplyActionButtonWithTooltip.svelte";
  import { Ellipsis, ReplyIcon, SmilePlus } from "@reintersect/ui/icons";
  import ReactionPicker from "./ReactionPicker.svelte";
  import { Popover } from "@reintersect/ui";
  import type { Emoji } from "@reintersect/ui/emojiPicker";
  import { useZero } from "$lib/components/zero";
  import { createId } from "@paralleldrive/cuid2";
  import { fade } from "svelte/transition";

  interface Props {
    reply:
      | Omit<NonNullable<ThisPostResult>["comments"][number], "replies">
      | NonNullable<ThisPostResult>["comments"][number];
    hovering: boolean;
    onReplyClick?: () => void;
  }

  const { reply, hovering, onReplyClick }: Props = $props();

  const isSubReply = $derived(!("replies" in reply));

  let openList = $state([false]);
  const forceOpen = $derived(openList.some((open) => open));
  const open = $derived(hovering || forceOpen);
  const z = useZero();

  const handleEmojiClick = (e: Emoji) => {
    z.mutate.commentReaction.create({
      emoji: e.skins[0].native,
      commentId: reply.id,
      id: createId(),
    });
  };
</script>

{#if open}
  <div
    class="absolute right-0 top-0 flex items-center gap-1 px-3"
    transition:fade={{ duration: 80 }}
  >
    {#if !isSubReply}
      <ReplyActionButtonWithTooltip icon={ReplyIcon} tooltip="Reply" onClick={onReplyClick} />
    {/if}
    <!-- <ReplyActionButtonWithTooltip icon={Check} tooltip="Resolve" /> -->
    <ReactionPicker bind:open={openList[0]} onEmojiClick={handleEmojiClick}>
      <Popover.Trigger>
        {#snippet child({ props: popoverProps })}
          <ReplyActionButtonWithTooltip icon={SmilePlus} tooltip="Add reaction" {...popoverProps} />
        {/snippet}
      </Popover.Trigger>
    </ReactionPicker>
    <ReplyActionButtonWithTooltip icon={Ellipsis} tooltip="More options" />
  </div>
{/if}
