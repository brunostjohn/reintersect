<script lang="ts">
  import type { ConversationEventReply } from "$lib/components/teams/postView/types";
  import Bell from "@lucide/svelte/icons/bell";
  import BellOff from "@lucide/svelte/icons/bell-off";
  import Gavel from "@lucide/svelte/icons/gavel";
  import LinkIcon from "@lucide/svelte/icons/link";
  import Pencil from "@lucide/svelte/icons/pencil";
  import ReplyIcon from "@lucide/svelte/icons/reply";
  import Trash from "@lucide/svelte/icons/trash";
  import { getReplyPermalink } from "@reintersect/effect/schema";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import RichContentContextMenuItems from "$lib/components/RichContentContextMenuItems.svelte";
  import { usePostDecisionState } from "$lib/components/teams/postView/postDecisionState.svelte";
  import SharePermalinkMenuItem from "$lib/components/teams/SharePermalinkMenuItem.svelte";
  import { useCommentSubscription } from "$lib/hooks";
  import { getReplyShareData } from "$lib/sharing";

  interface Props {
    reply: ConversationEventReply;
    isSubReply?: boolean;
    teamSlug: string;
    onReplySelect?: () => void;
    onDelete: () => void;
    onEdit?: () => void;
  }

  const {
    reply,
    isSubReply = false,
    teamSlug,
    onReplySelect = () => {},
    onDelete,
    onEdit,
  }: Props = $props();

  const auth = useAuthContext();
  const decisions = usePostDecisionState();

  const isAuthor = $derived(reply.author?.user?.id === auth.userId);
  const canDelete = $derived(isAuthor);
  const canEdit = $derived(isAuthor);

  const commentIdToSubscribe = $derived(
    isSubReply && reply.repliesToId ? reply.repliesToId : reply.id,
  );

  const subscription = useCommentSubscription(() => ({ commentId: commentIdToSubscribe }));

  const handleCopyLink = () => {
    navigator.clipboard.writeText(
      getReplyPermalink({
        origin: window.location.origin,
        parentReplyId: isSubReply ? reply.repliesToId : undefined,
        postId: reply.postId,
        replyId: reply.id,
        teamSlug,
      }),
    );
  };

  const handleToggleSubscription = async () => {
    const { client } = subscription.toggle();
    await client;
  };
</script>

<DropdownContextMenu.Content onCloseAutoFocus={(e) => e.preventDefault()}>
  <RichContentContextMenuItems />
  {#if canEdit && onEdit}
    <DropdownContextMenu.Item closeOnSelect onSelect={onEdit}>
      <Pencil class="mr-2 size-4" />
      Edit
    </DropdownContextMenu.Item>
  {/if}
  <DropdownContextMenu.Item onSelect={onReplySelect} closeOnSelect>
    <ReplyIcon class="mr-2 size-4" />
    Reply{isSubReply ? " to this thread" : ""}
  </DropdownContextMenu.Item>
  <DropdownContextMenu.Item closeOnSelect onSelect={handleCopyLink}>
    <LinkIcon class="mr-2 size-4" />
    Copy reply link
  </DropdownContextMenu.Item>
  <SharePermalinkMenuItem
    label="Share reply"
    getShareData={() =>
      getReplyShareData({
        origin: window.location.origin,
        parentReplyId: isSubReply ? reply.repliesToId : undefined,
        postId: reply.postId,
        replyId: reply.id,
        teamSlug,
      })}
  />
  {#if decisions.enabled}
    <DropdownContextMenu.Item
      closeOnSelect
      disabled={decisions.pending}
      onSelect={() => void decisions.resolveUsingReply(reply.id)}
    >
      <Gavel class="mr-2 size-4" />
      Resolve using this reply
    </DropdownContextMenu.Item>
  {/if}
  <DropdownContextMenu.Item closeOnSelect onSelect={handleToggleSubscription}>
    {#if subscription.isSubscribed}
      <BellOff class="mr-2 size-4" />
      Unsubscribe from this thread
    {:else}
      <Bell class="mr-2 size-4" />
      Subscribe to this thread
    {/if}
  </DropdownContextMenu.Item>
  {#if canDelete}
    <DropdownContextMenu.Separator />
    <DropdownContextMenu.Item closeOnSelect destructive onSelect={onDelete}>
      <Trash class="mr-2 size-4" />
      Delete reply
    </DropdownContextMenu.Item>
  {/if}
</DropdownContextMenu.Content>
