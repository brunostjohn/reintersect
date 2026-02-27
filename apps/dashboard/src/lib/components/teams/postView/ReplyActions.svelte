<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import { queries, mutators } from "@reintersect/backend/zero";
  import ReplyActionButtonWithTooltip from "./ReplyActionButtonWithTooltip.svelte";
  import { Ellipsis, ReplyIcon, SmilePlus } from "@reintersect/ui/icons";
  import ReactionPicker from "./ReactionPicker.svelte";
  import { Popover, DropdownContextMenu } from "@reintersect/ui";
  import type { Emoji } from "@reintersect/ui/emojiPicker";
  import { useZero } from "$lib/components/zero";
  import { createId } from "@paralleldrive/cuid2";
  import { fade } from "svelte/transition";

  interface Props {
    reply:
      | Omit<
          NonNullable<QueryResultType<typeof queries.posts.thisPost>>["comments"][number],
          "replies"
        >
      | NonNullable<QueryResultType<typeof queries.posts.thisPost>>["comments"][number];
    hovering: boolean;
    onReplyClick?: () => void;
    dropdownOpen: boolean;
    emojiPickerOpen?: boolean;
    onEmojiPickerOpenChange: (open: boolean) => void;
  }

  let {
    reply,
    hovering,
    onReplyClick,
    dropdownOpen,
    emojiPickerOpen = $bindable(false),
    onEmojiPickerOpenChange = () => {},
  }: Props = $props();

  const open = $derived(hovering || emojiPickerOpen || dropdownOpen);
  const z = useZero();

  const isSubReply = $derived(!("replies" in reply));

  const handleEmojiClick = (e: Emoji) => {
    z.mutate(
      mutators.commentReaction.create({
        emoji: e.skins[0].native,
        commentId: reply.id,
        id: createId(),
      })
    );
  };
</script>

{#if open}
  <div
    class="absolute right-0 top-0 flex items-center gap-1 px-3"
    transition:fade={{ duration: 80 }}
  >
    <ReplyActionButtonWithTooltip
      icon={ReplyIcon}
      tooltip={isSubReply ? "Reply to Thread" : "Reply"}
      onClick={onReplyClick}
    />
    <!-- <ReplyActionButtonWithTooltip icon={Check} tooltip="Resolve" /> -->
    <ReactionPicker
      bind:open={emojiPickerOpen}
      onEmojiClick={handleEmojiClick}
      onOpenChange={onEmojiPickerOpenChange}
    >
      <Popover.Trigger>
        {#snippet child({ props: popoverProps })}
          <ReplyActionButtonWithTooltip icon={SmilePlus} tooltip="Add reaction" {...popoverProps} />
        {/snippet}
      </Popover.Trigger>
    </ReactionPicker>
    <DropdownContextMenu.Button>
      {#snippet child({ props: dropdownProps })}
        <ReplyActionButtonWithTooltip
          reversePropsOrder
          icon={Ellipsis}
          tooltip="More options"
          {...dropdownProps}
        />
      {/snippet}
    </DropdownContextMenu.Button>
  </div>
{/if}
