<script lang="ts">
  import { AlertDialog, buttonVariants, Dropdown } from "@reintersect/ui";
  import { LoaderCircle, Trash } from "@reintersect/ui/icons";

  import { eden, edenMutate } from "$lib/backendClient";
  import { reactiveQueryArgs } from "$lib/hooks";
  import { createMutation } from "@tanstack/svelte-query";
  import { toast } from "svelte-sonner";
  import { dev } from "$app/environment";
  import { tick } from "svelte";

  interface Props {
    commentId: string;
    teamSlug: string;
    postId: string;
    // this isn't actually called when the mutation succeeds, but it is called when the mutation is
    // settled, so it's gonna need a rename
    onSuccess: () => void;
  }

  const { commentId, teamSlug, postId, onSuccess }: Props = $props();

  let open = $state(false);

  const utils = eden.getUtils();
  const deleteCommentMutation = createMutation(
    reactiveQueryArgs(() => ({
      key: ["deleteComment", commentId, teamSlug, postId],
      mutationFn: async () => {
        const { error } = await edenMutate
          .team({ slug: teamSlug })
          .messageBoardPost({ postId })
          .comment({ commentId })
          .delete({});

        if (error) {
          throw error;
        }

        return { success: true };
      },
      onSettled: async () => {
        utils
          .team({ slug: teamSlug })
          .messageBoardPost({ postId })
          .infiniteComments.get.invalidate({ limit: 50 });
        utils.team({ slug: teamSlug }).messageBoardPost({ postId }).infiniteComments.get.refetch({
          limit: 50,
        });

        open = false;
        await tick();
        await tick();
        await tick();
        await tick();
        onSuccess();
      },
      onSuccess: async () => {
        utils
          .team({ slug: teamSlug })
          .messageBoardPost({ postId })
          .infiniteComments.get.setData(
            { limit: 50 },
            // @ts-expect-error - badly typed
            (data) => {
              const oldData = data as unknown as {
                pages: {
                  comments: { id: string }[];
                  nextCursor: string | null;
                }[];
                pageParams: null[];
              };

              return {
                pages: oldData.pages.map((page) => ({
                  ...page,
                  comments: page.comments.filter((comment) => comment.id !== commentId),
                })),
                pageParams: oldData.pageParams,
              };
            }
          );
      },
      onError: (e) => {
        toast.error("Failed to delete comment", {
          description: dev ? JSON.stringify(e) : undefined,
        });
      },
    }))
  );

  const mutate = () => {
    $deleteCommentMutation.mutateAsync();
  };
</script>

<AlertDialog.Root bind:open>
  <AlertDialog.Trigger>
    {#snippet child({ props })}
      <Dropdown.Item {...props} closeOnSelect={false} class="text-red-500">
        <Trash class="mr-2 size-4" />
        <span>Delete</span>
      </Dropdown.Item>
    {/snippet}
  </AlertDialog.Trigger>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>Are you absolutely sure?</AlertDialog.Title>
      <AlertDialog.Description>
        This action cannot be undone. This will permanently delete the comment and remove all data
        associated with it. This includes all replies, and other data. We cannot recover this data
        once it is deleted.
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel disabled={$deleteCommentMutation.isPending}>Cancel</AlertDialog.Cancel>
      <AlertDialog.Action
        class={buttonVariants({ variant: "destructive" })}
        disabled={$deleteCommentMutation.isPending}
        onclick={mutate}
      >
        {#if $deleteCommentMutation.isPending}
          <LoaderCircle class="size-4 animate-spin" /> Please wait...
        {:else}
          Delete Comment
        {/if}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
