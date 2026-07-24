<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import Bell from "@lucide/svelte/icons/bell";
  import BellOff from "@lucide/svelte/icons/bell-off";
  import LinkIcon from "@lucide/svelte/icons/link";
  import Pencil from "@lucide/svelte/icons/pencil";
  import ReplyIcon from "@lucide/svelte/icons/reply";
  import Trash from "@lucide/svelte/icons/trash";
  import { AlertDialog, DropdownContextMenu } from "@reintersect/ui";
  import { mutators, type queries } from "@reintersect/zero";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import RichContentContextMenuItems from "$lib/components/RichContentContextMenuItems.svelte";
  import SharePermalinkMenuItem from "$lib/components/teams/SharePermalinkMenuItem.svelte";
  import { useZero } from "$lib/components/zero";
  import { useCommentSubscription } from "$lib/hooks";
  import { getReplyPermalink, getReplyShareData } from "$lib/sharing";

  interface Props {
    reply:
      | NonNullable<QueryResultType<typeof queries.replies.replies>>[number]
      | NonNullable<QueryResultType<typeof queries.replies.replies>>[number]["replies"][number];
    isSubReply?: boolean;
    teamSlug: string;
    onReplySelect?: () => void;
    onEdit?: () => void;
    parentComment?: NonNullable<QueryResultType<typeof queries.replies.replies>>[number];
  }

  const {
    reply: maybeReply,
    isSubReply = false,
    teamSlug,
    onReplySelect = () => {},
    onEdit,
    parentComment: _parentComment,
  }: Props = $props();

  const auth = useAuthContext();
  const z = useZero();

  const reply = $derived(
    maybeReply as NonNullable<QueryResultType<typeof queries.replies.replies>>[number],
  );
  const subreply = $derived(
    maybeReply as NonNullable<QueryResultType<typeof queries.replies.replies>>[number],
  );

  const isAuthor = $derived(maybeReply.author?.user?.id === auth.userId);
  const canDelete = $derived(isAuthor);
  const canEdit = $derived(isAuthor);

  let openDeleteDialog = $state(false);
  const handleDelete = async () => {
    const { client } = z.mutate(
      mutators.comment.delete({
        id: isSubReply ? subreply.id : reply.id,
      }),
    );

    await client;

    openDeleteDialog = false;
  };

  const commentIdToSubscribe = $derived(
    isSubReply && subreply.repliesToId ? subreply.repliesToId : reply.id,
  );

  const subscription = useCommentSubscription(() => ({ commentId: commentIdToSubscribe }));

  const handleCopyLink = () => {
    navigator.clipboard.writeText(
      getReplyPermalink({
        origin: window.location.origin,
        parentReplyId: isSubReply ? subreply.repliesToId : undefined,
        postId: reply.postId,
        replyId: maybeReply.id,
        teamSlug,
      }),
    );
  };

  const handleToggleSubscription = async () => {
    const { client } = subscription.toggle();
    await client;
  };
</script>

<AlertDialog.Root bind:open={openDeleteDialog}>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>Are you absolutely sure?</AlertDialog.Title>
      <AlertDialog.Description>
        This action cannot be undone. This will permanently delete the reply and remove all data
        associated with it. This includes all replies, and other data. We cannot recover this data
        once it is deleted.
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel>Cancel</AlertDialog.Cancel>
      <AlertDialog.Action
        class="bg-destructive text-destructive-foreground hover:bg-destructive/90"
        onclick={handleDelete}
        >Delete my reply</AlertDialog.Action
      >
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>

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
        parentReplyId: isSubReply ? subreply.repliesToId : undefined,
        postId: reply.postId,
        replyId: maybeReply.id,
        teamSlug,
      })}
  />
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
    <DropdownContextMenu.Item closeOnSelect destructive onSelect={() => (openDeleteDialog = true)}>
      <Trash class="mr-2 size-4" />
      Delete reply
    </DropdownContextMenu.Item>
  {/if}
</DropdownContextMenu.Content>
