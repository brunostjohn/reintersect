<script lang="ts">
  import type { ConversationEventReply } from "$lib/components/teams/postView/types";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import Pencil from "@lucide/svelte/icons/pencil";
  import ReplyIcon from "@lucide/svelte/icons/reply";
  import SmilePlus from "@lucide/svelte/icons/smile-plus";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import { cn, DropdownContextMenu, mergeProps, Popover } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { analytics } from "$lib/analytics";
  import { useCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import ReactionPicker from "$lib/components/teams/postView/ReactionPicker.svelte";
  import ReplyActionButtonWithTooltip from "$lib/components/teams/postView/ReplyActionButtonWithTooltip.svelte";
  import { useZero } from "$lib/components/zero";
  import { testIdProps } from "$lib/utils";

  interface Props {
    reply: Pick<ConversationEventReply, "id" | "postId" | "repliesToId">;
    teamId?: string | null;
    hovering: boolean;
    onReplyClick?: () => void;
    onEdit?: () => void;
    canEdit?: boolean;
    dropdownOpen: boolean;
    emojiPickerOpen?: boolean;
    onEmojiPickerOpenChange: (open: boolean) => void;
    live?: boolean;
  }

  let {
    reply,
    teamId,
    hovering,
    onReplyClick,
    onEdit,
    canEdit = false,
    dropdownOpen,
    emojiPickerOpen = $bindable(false),
    onEmojiPickerOpenChange = () => {},
    live = true,
  }: Props = $props();

  const open = $derived(hovering || emojiPickerOpen || dropdownOpen);
  const z = useZero();
  const circleWritable = useCircleWritable();

  const isSubReply = $derived(reply.repliesToId !== null);
  const replyButtonProps = {
    onpointerdown: (event: PointerEvent) => event.preventDefault(),
    onmousedown: (event: MouseEvent) => event.preventDefault(),
  };

  const handleReactionSelect = (emoji: string) => {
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
    "relative -my-2.5 -mr-3.5 ml-auto flex shrink-0 items-center gap-0 lg:my-0 lg:mr-0 lg:gap-1 lg:absolute lg:right-0 lg:top-0 lg:px-3",
    "[@container_reply_(max-width:479px)]:-my-0.5 [@container_reply_(max-width:479px)]:-mr-1.5",
    "lg:[@container_reply_(max-width:479px)]:right-1.5 lg:[@container_reply_(max-width:479px)]:-top-[5px] lg:[@container_reply_(max-width:479px)]:m-0 lg:[@container_reply_(max-width:479px)]:gap-0.5 lg:[@container_reply_(max-width:479px)]:rounded-full lg:[@container_reply_(max-width:479px)]:border lg:[@container_reply_(max-width:479px)]:bg-background lg:[@container_reply_(max-width:479px)]:p-0.5 lg:[@container_reply_(max-width:479px)]:shadow-sm",
    !open && "lg:pointer-events-none lg:opacity-0 lg:focus-within:pointer-events-auto lg:focus-within:opacity-100",
  )}
>
  {#if circleWritable.current}
    <div class="hidden items-center gap-1 lg:flex lg:[@container_reply_(max-width:479px)]:gap-0.5">
      {#if canEdit && onEdit}
        <ReplyActionButtonWithTooltip
          icon={Pencil}
          tooltip={m.common_actions_edit()}
          onClick={onEdit}
          {live}
        />
      {/if}
      <ReplyActionButtonWithTooltip
        icon={ReplyIcon}
        tooltip={isSubReply ? m.circles_reply_to_thread() : m.common_actions_reply()}
        onClick={onReplyClick}
        buttonProps={replyButtonProps}
        {live}
      />
      {#if live}
        <ReactionPicker
          bind:open={emojiPickerOpen}
          {teamId}
          onReactionSelect={handleReactionSelect}
          onOpenChange={onEmojiPickerOpenChange}
        >
          <Popover.Trigger>
            {#snippet child({ props: popoverProps })}
              <ReplyActionButtonWithTooltip
                icon={SmilePlus}
                tooltip={m.common_actions_add_reaction()}
                buttonProps={popoverProps}
              />
            {/snippet}
          </Popover.Trigger>
        </ReactionPicker>
      {:else}
        <ReplyActionButtonWithTooltip
          icon={SmilePlus}
          tooltip={m.common_actions_add_reaction()}
          live={false}
        />
      {/if}
    </div>
    <div class="flex items-center gap-0 lg:hidden">
      <ReplyActionButtonWithTooltip
        icon={ReplyIcon}
        tooltip={isSubReply ? m.circles_reply_to_thread() : m.common_actions_reply()}
        onClick={onReplyClick}
        buttonProps={replyButtonProps}
        mobile
        {live}
      />
    </div>
  {/if}
  {#if live}
    <DropdownContextMenu.Button>
      {#snippet child({ props: dropdownProps })}
        <ReplyActionButtonWithTooltip
          icon={Ellipsis}
          tooltip={m.common_a11y_more_options()}
          mobile
          buttonProps={mergeProps(testIdProps("replyMoreOptions"), dropdownProps)}
        />
      {/snippet}
    </DropdownContextMenu.Button>
  {:else}
    <ReplyActionButtonWithTooltip
      icon={Ellipsis}
      tooltip={m.common_a11y_more_options()}
      mobile
      live={false}
    />
  {/if}
</div>
