<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import Bell from "@lucide/svelte/icons/bell";
  import BellOff from "@lucide/svelte/icons/bell-off";
  import LinkIcon from "@lucide/svelte/icons/link";
  import Pencil from "@lucide/svelte/icons/pencil";
  import Trash from "@lucide/svelte/icons/trash";
  import { mutators, type queries } from "@reintersect/backend/zero";
  import { AlertDialog, DropdownContextMenu } from "@reintersect/ui";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useZero } from "$lib/components/zero";
  import { usePostSubscription } from "$lib/hooks";

  interface Props {
    post: NonNullable<QueryResultType<typeof queries.circles.postsInCircle>>[number];
    teamSlug: string;
    redirectToCircleAfterDelete?: boolean;
    onEdit?: () => void;
  }

  const { post, teamSlug, redirectToCircleAfterDelete = false, onEdit }: Props = $props();

  const auth = useAuthContext();
  const z = useZero();

  const isAuthor = $derived(post.author?.user?.id === auth.userId);

  let openDeleteDialog = $state(false);
  const handleDelete = async () => {
    const { client } = z.mutate(
      mutators.post.delete({
        postId: post.id,
        teamSlug,
      }),
    );

    await client;

    openDeleteDialog = false;

    if (redirectToCircleAfterDelete) {
      await goto(resolve(`/circles/${teamSlug}`));
    }
  };

  const subscription = usePostSubscription(() => ({ postId: post.id }));

  const handleCopyLink = () => {
    navigator.clipboard.writeText(
      `${window.location.origin}/circles/${teamSlug}/conversation/${post.id}`,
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
        This action cannot be undone. This will permanently delete the conversation and remove all
        data associated with it. This includes all replies, reactions, and other data. We cannot
        recover this data once it is deleted.
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel>Cancel</AlertDialog.Cancel>
      <AlertDialog.Action
        class="bg-destructive text-foreground hover:bg-destructive/90"
        onclick={handleDelete}
        >Delete conversation</AlertDialog.Action
      >
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>

<DropdownContextMenu.Content
  onCloseAutoFocus={(e) => e.preventDefault()}
  class="bg-opacity-30 backdrop-blur-lg backdrop-brightness-50 backdrop-saturate-150"
>
  {#if isAuthor && onEdit}
    <DropdownContextMenu.Item closeOnSelect onSelect={onEdit}>
      <Pencil class="mr-2 size-4" />
      Edit
    </DropdownContextMenu.Item>
  {/if}
  <DropdownContextMenu.Item closeOnSelect onSelect={handleCopyLink}>
    <LinkIcon class="mr-2 size-4" />
    Copy link
  </DropdownContextMenu.Item>
  <DropdownContextMenu.Item closeOnSelect onSelect={handleToggleSubscription}>
    {#if subscription.isSubscribed}
      <BellOff class="mr-2 size-4" />
      Unsubscribe from this conversation
    {:else}
      <Bell class="mr-2 size-4" />
      Subscribe to this conversation
    {/if}
  </DropdownContextMenu.Item>
  {#if isAuthor}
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
