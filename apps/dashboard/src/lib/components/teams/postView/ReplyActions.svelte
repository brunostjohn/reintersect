<script lang="ts">
  import type { Emoji } from "@reintersect/ui/emojiPicker";
  import type { ConversationEventReply } from "$lib/components/teams/postView/types";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import Pencil from "@lucide/svelte/icons/pencil";
  import ReplyIcon from "@lucide/svelte/icons/reply";
  import SmilePlus from "@lucide/svelte/icons/smile-plus";
  import { createId } from "@paralleldrive/cuid2";
  import { cn, DropdownContextMenu, mergeProps, Popover } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { analytics } from "$lib/analytics";
  import ReactionPicker from "$lib/components/teams/postView/ReactionPicker.svelte";
  import ReplyActionButtonWithTooltip from "$lib/components/teams/postView/ReplyActionButtonWithTooltip.svelte";
  import { useZero } from "$lib/components/zero";
  import { testIdProps } from "$lib/utils";

  interface Props {
    reply: ConversationEventReply;
    hovering: boolean;
    onReplyClick?: () => void;
    onEdit?: () => void;
    isOwnComment?: boolean;
    dropdownOpen: boolean;
    emojiPickerOpen?: boolean;
    onEmojiPickerOpenChange: (open: boolean) => void;
    live?: boolean;
  }

  let {
    reply,
    hovering,
    onReplyClick,
    onEdit,
    isOwnComment = false,
    dropdownOpen,
    emojiPickerOpen = $bindable(false),
    onEmojiPickerOpenChange = () => {},
    live = true,
  }: Props = $props();

  const open = $derived(hovering || emojiPickerOpen || dropdownOpen);
  const z = useZero();

  const isSubReply = $derived(reply.repliesToId !== null);

  const handleEmojiClick = (e: Emoji) => {
    const emoji = e.skins[0].native;
    analytics.capture("comment_reaction_selected", {
      action: "add",
      comment_id: reply.id,
      emoji,
      post_id: reply.postId,
      source: "reaction_picker",
    });
    z.mutate(
      mutators.commentReaction.create({
        emoji,
        commentId: reply.id,
        id: createId(),
        createdAt: Date.now(),
      }),
    );
  };
</script>

<div
  class={cn(
    "relative ml-auto flex shrink-0 items-center gap-0 lg:gap-1 lg:absolute lg:right-0 lg:top-0 lg:px-3",
    !open && "lg:pointer-events-none lg:opacity-0 lg:focus-within:pointer-events-auto lg:focus-within:opacity-100"
  )}
>
  <div class="hidden items-center gap-1 lg:flex">
    {#if isOwnComment && onEdit}
      <ReplyActionButtonWithTooltip icon={Pencil} tooltip="Edit" onClick={onEdit} {live} />
    {/if}
    <ReplyActionButtonWithTooltip
      icon={ReplyIcon}
      tooltip={isSubReply ? "Reply to Thread" : "Reply"}
      onClick={onReplyClick}
      {live}
    />
    {#if live}
      <ReactionPicker
        bind:open={emojiPickerOpen}
        onEmojiClick={handleEmojiClick}
        onOpenChange={onEmojiPickerOpenChange}
      >
        <Popover.Trigger>
          {#snippet child({ props: popoverProps })}
            <ReplyActionButtonWithTooltip
              icon={SmilePlus}
              tooltip="Add reaction"
              buttonProps={popoverProps}
            />
          {/snippet}
        </Popover.Trigger>
      </ReactionPicker>
    {:else}
      <ReplyActionButtonWithTooltip icon={SmilePlus} tooltip="Add reaction" live={false} />
    {/if}
  </div>
  <div class="flex items-center gap-0 lg:hidden">
    {#if isOwnComment && onEdit}
      <ReplyActionButtonWithTooltip icon={Pencil} tooltip="Edit" onClick={onEdit} mobile {live} />
    {/if}
    <ReplyActionButtonWithTooltip
      icon={ReplyIcon}
      tooltip={isSubReply ? "Reply to Thread" : "Reply"}
      onClick={onReplyClick}
      mobile
      {live}
    />
  </div>
  {#if live}
    <DropdownContextMenu.Button>
      {#snippet child({ props: dropdownProps })}
        <ReplyActionButtonWithTooltip
          icon={Ellipsis}
          tooltip="More options"
          mobile
          buttonProps={mergeProps(testIdProps("replyMoreOptions"), dropdownProps)}
        />
      {/snippet}
    </DropdownContextMenu.Button>
  {:else}
    <ReplyActionButtonWithTooltip icon={Ellipsis} tooltip="More options" mobile live={false} />
  {/if}
</div>
