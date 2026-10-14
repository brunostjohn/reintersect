<script lang="ts">
  import type { ActorIdentityKind } from "@reintersect/effect/clientUtils";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { conversationHasByline } from "@reintersect/effect/clientUtils";
  import { AlertDialog, Skeleton } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useRowSync, useZeroMutation } from "$lib/components/zero";
  import { isOwnedBy } from "$lib/identity/actorIdentity";
  import { editDrafts, postContentEditKey, postTitleEditKey } from "$lib/stores/editDrafts.svelte";

  interface Props {
    open: boolean;
    postId: string;
    teamSlug: string;
    authorId: string;
    authorName?: string;
    authorKind?: ActorIdentityKind;
    redirectToCircleAfterDelete?: boolean;
  }

  let {
    open = $bindable(),
    postId,
    teamSlug,
    authorId,
    authorName,
    authorKind,
    redirectToCircleAfterDelete = false,
  }: Props = $props();

  const auth = useAuthContext();
  const isAuthor = $derived(isOwnedBy(authorId, auth.memberId));
  const byline = $derived(conversationHasByline(authorKind));

  const rowSync = useRowSync();

  const deletePost = useZeroMutation(() => ({
    mutator: mutators.post.delete,
    key: (args) => args.postId,
    errorMessage: m.common_feedback_delete_conversation_failed(),
    onSuccess: async (args) => {
      rowSync?.remove([args.postId]);
      open = false;

      if (redirectToCircleAfterDelete) {
        await goto(resolve(`/circles/${args.teamSlug}`));
      }
    },
    onServerSettled: (outcome, args) => {
      if (outcome.type !== "success") return;

      editDrafts.cancel(postTitleEditKey(args.postId));
      editDrafts.cancel(postContentEditKey(args.postId));
    },
  }));

  const handleDelete = () => {
    if (deletePost.isPendingFor(postId)) return;

    void deletePost.mutate({ postId, teamSlug });
  };
</script>

<AlertDialog.Root bind:open>
  <AlertDialog.Content escapeKeydownBehavior={deletePost.isPending ? "ignore" : "close"}>
    <AlertDialog.Header>
      <AlertDialog.Title>{m.common_feedback_are_you_absolutely_sure()}</AlertDialog.Title>
      <AlertDialog.Description>
        {#if isAuthor}
          {m.circles_delete_post_description_own()}
        {:else if !byline}
          {m.circles_delete_post_description_unattributed()}
        {:else if authorName}
          {m.circles_delete_post_description_other({ authorName })}
        {:else}
          <Skeleton tag="span" class="inline-block h-4 w-full" aria-hidden="true" />
        {/if}
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel disabled={deletePost.isPending}
        >{m.common_actions_cancel()}</AlertDialog.Cancel
      >
      <AlertDialog.Action
        class="bg-destructive text-foreground hover:bg-destructive/90"
        disabled={deletePost.isPending}
        onclick={handleDelete}
      >
        {#if deletePost.isPending}
          <LoaderCircle class="size-4 animate-spin motion-reduce:animate-none" />
          {m.common_status_deleting()}
        {:else}
          {m.common_actions_delete_conversation()}
        {/if}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
