<script lang="ts">
  import type { QueryResultType } from "@rocicorp/zero";
  import { queries } from "@reintersect/backend/zeroSchema";
  import { DropdownContextMenu, AlertDialog } from "@reintersect/ui";
  import { LinkIcon, ReplyIcon, Trash, UserRoundPlus, UserRoundMinus } from "@reintersect/ui/icons";
  import { useAuthContext } from "$lib/components/AuthGuard.svelte";
  import { useZero } from "$lib/components/zero";
  import { mutators } from "@reintersect/backend/zeroSchema";
  import { createId } from "@paralleldrive/cuid2";

  interface Props {
    reply:
      | NonNullable<QueryResultType<typeof queries.posts.thisPost>>["comments"][number]
      | NonNullable<
          NonNullable<
            QueryResultType<typeof queries.posts.thisPost>
          >["comments"][number]["replies"][number]
        >;
    isSubReply?: boolean;
    teamSlug: string;
    onReplySelect?: () => void;
    parentComment?: NonNullable<QueryResultType<typeof queries.posts.thisPost>>["comments"][number];
  }

  const {
    reply: maybeReply,
    isSubReply = false,
    teamSlug,
    onReplySelect = () => {},
    parentComment,
  }: Props = $props();

  const auth = useAuthContext();
  const z = useZero();

  const reply = $derived(
    maybeReply as NonNullable<QueryResultType<typeof queries.posts.thisPost>>["comments"][number]
  );
  const subreply = $derived(
    maybeReply as NonNullable<
      NonNullable<
        QueryResultType<typeof queries.posts.thisPost>
      >["comments"][number]["replies"][number]
    >
  );

  const canDeleteReply = $derived(reply.author?.user?.id === auth.userId);
  const canDeleteSubreply = $derived(subreply.author?.user?.id === auth.userId);
  const canDelete = $derived(canDeleteReply || canDeleteSubreply);

  let openDeleteDialog = $state(false);
  const handleDelete = async () => {
    const { client } = z.mutate(
      mutators.comment.delete({
        id: isSubReply ? subreply.id : reply.id,
      })
    );

    await client;

    openDeleteDialog = false;
  };

  const isSubscribed = $derived(
    isSubReply && parentComment
      ? parentComment.subscribers?.teamMember?.memberId === auth.memberId &&
          parentComment.subscribers?.receiveNotifications
      : reply.subscribers?.teamMember?.memberId === auth.memberId &&
          reply.subscribers?.receiveNotifications
  );

  const commentIdToSubscribe = $derived(
    isSubReply && subreply.repliesToId ? subreply.repliesToId : reply.id
  );

  const handleSubscribe = async () => {
    const { client } = z.mutate(
      mutators.comment.subscribeThread({
        commentId: commentIdToSubscribe,
        id: createId(),
        receiveNotifications: true,
      })
    );

    await client;
  };
  const handleUnsubscribe = async () => {
    const { client } = z.mutate(
      mutators.comment.subscribeThread({
        commentId: commentIdToSubscribe,
        id: createId(),
        receiveNotifications: false,
      })
    );

    await client;
  };

  const handleCopyLink = () => {
    navigator.clipboard.writeText(
      `${window.location.origin}/circles/${teamSlug}/conversation/${reply.postId}#reply-${isSubReply ? subreply.repliesToId : reply.id}${isSubReply ? `-subreply-${subreply.id}` : ""}`
    );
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
        onclick={handleDelete}>Delete my reply</AlertDialog.Action
      >
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>

<DropdownContextMenu.Content
  onCloseAutoFocus={(e) => e.preventDefault()}
  class="bg-opacity-30 backdrop-blur-lg backdrop-brightness-50 backdrop-saturate-150"
>
  <DropdownContextMenu.Item onSelect={onReplySelect} closeOnSelect onlyContextMenu={!isSubReply}>
    <ReplyIcon class="mr-2 size-4" />
    Reply{isSubReply ? " to this thread" : ""}
  </DropdownContextMenu.Item>
  <DropdownContextMenu.Item closeOnSelect onSelect={handleCopyLink}>
    <LinkIcon class="mr-2 size-4" />
    Copy link
  </DropdownContextMenu.Item>
  <DropdownContextMenu.Item
    closeOnSelect
    onSelect={isSubscribed ? handleUnsubscribe : handleSubscribe}
    class="text-destructive-foreground"
  >
    {#if isSubscribed}
      <UserRoundMinus class="mr-2 size-4" />
      Unsubscribe from this thread
    {:else}
      <UserRoundPlus class="mr-2 size-4" />
      Subscribe to this thread
    {/if}
  </DropdownContextMenu.Item>
  {#if canDelete}
    <DropdownContextMenu.Item
      closeOnSelect
      onSelect={() => (openDeleteDialog = true)}
      class="text-destructive-foreground"
    >
      <Trash class="mr-2 size-4" />
      Delete
    </DropdownContextMenu.Item>
  {/if}
</DropdownContextMenu.Content>
