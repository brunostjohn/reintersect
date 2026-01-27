<script lang="ts">
  import type { QueryResultType } from "@rocicorp/zero";
  import { queries } from "@reintersect/backend/zeroSchema";
  import { DropdownContextMenu, AlertDialog } from "@reintersect/ui";
  import { LinkIcon, UserRoundPlus, UserRoundMinus, Trash } from "@reintersect/ui/icons";
  import { useAuthContext } from "$lib/components/AuthGuard.svelte";
  import { useZero } from "$lib/components/zero";
  import { mutators } from "@reintersect/backend/zeroSchema";
  import { createId } from "@paralleldrive/cuid2";
  import { dev } from "$lib/utils";
  import { toast } from "svelte-sonner";

  interface Props {
    post: NonNullable<QueryResultType<typeof queries.circles.postsInCircle>>[number];
    teamSlug: string;
  }

  const { post, teamSlug }: Props = $props();

  const auth = useAuthContext();
  const z = useZero();

  const canDelete = $derived(post.author?.user?.id === auth.userId);

  let openDeleteDialog = $state(false);
  const handleDelete = async () => {
    const { client } = z.mutate(
      mutators.post.delete({
        postId: post.id,
        teamSlug,
      })
    );

    await client;

    openDeleteDialog = false;
  };

  const isSubscribed = $derived(
    post.subscribers?.teamMember?.memberId === auth.memberId &&
      post.subscribers?.receiveNotifications
  );

  const handleSubscribe = async () => {
    const { client, server } = z.mutate(
      mutators.post.subscribeComments({
        postId: post.id,
        id: createId(),
        receiveNotifications: true,
      })
    );

    server.catch((e) => {
      if (dev) console.error(e);
      toast.error("Something went wrong while subscribing to the conversation.", {
        description: "Please try again.",
      });
    });
    await client;
  };

  const handleUnsubscribe = async () => {
    const { client, server } = z.mutate(
      mutators.post.subscribeComments({
        postId: post.id,
        id: createId(),
        receiveNotifications: false,
      })
    );

    server.catch((e) => {
      if (dev) console.error(e);
      toast.error("Something went wrong while unsubscribing from the conversation.", {
        description: "Please try again.",
      });
    });

    await client;
  };

  const handleCopyLink = () => {
    navigator.clipboard.writeText(
      `${window.location.origin}/circles/${teamSlug}/conversation/${post.id}`
    );
  };
</script>

<AlertDialog.Root bind:open={openDeleteDialog}>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>Are you absolutely sure?</AlertDialog.Title>
      <AlertDialog.Description>
        This action cannot be undone. This will permanently delete the conversation and remove all
        data associated with it. This includes all replies, reactions, and other data. We cannot
        recover this data once it is deleted.
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel>Cancel</AlertDialog.Cancel>
      <AlertDialog.Action
        class="bg-destructive text-foreground hover:bg-destructive/90"
        onclick={handleDelete}>Delete conversation</AlertDialog.Action
      >
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>

<DropdownContextMenu.Content
  onCloseAutoFocus={(e) => e.preventDefault()}
  class="bg-opacity-30 backdrop-blur-lg backdrop-brightness-50 backdrop-saturate-150"
>
  <DropdownContextMenu.Item closeOnSelect onSelect={handleCopyLink}>
    <LinkIcon class="mr-2 size-4" />
    Copy link
  </DropdownContextMenu.Item>
  <DropdownContextMenu.Item
    closeOnSelect
    onSelect={isSubscribed ? handleUnsubscribe : handleSubscribe}
  >
    {#if isSubscribed}
      <UserRoundMinus class="mr-2 size-4" />
      Unsubscribe from this conversation
    {:else}
      <UserRoundPlus class="mr-2 size-4" />
      Subscribe to this conversation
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
