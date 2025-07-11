<script lang="ts">
  import { AlertDialog, buttonVariants, Dropdown } from "@reintersect/ui";
  import { LoaderCircle, Trash } from "@reintersect/ui/icons";

  import { eden, edenRaw, queries, type InferOutput } from "$lib/backendClient";
  import { reactiveQueryArgs } from "$lib/hooks";
  import { createMutation, useQueryClient } from "@tanstack/svelte-query";
  import { toast } from "svelte-sonner";
  import { dev } from "$app/environment";
  import { tick } from "svelte";
  import type { InfiniteData } from "@tanstack/svelte-query";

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

  const queryClient = useQueryClient();
  const deleteCommentMutation = createMutation(
    reactiveQueryArgs(() => ({
      key: ["deleteComment", commentId, teamSlug, postId],
      mutationFn: async () => {
        const { error } = await edenRaw
          .team({ slug: teamSlug })
          .messageBoardPost({ postId })
          .comment({ commentId })
          .delete(
            {},
            {
              headers: {
                transformed: true,
              },
            }
          );

        if (error) {
          throw error;
        }

        return { success: true };
      },
      onSettled: async () => {
        queryClient.invalidateQueries({
          queryKey: queries
            .team({ slug: teamSlug })
            .messageBoardPost({ postId })
            .infiniteComments.get.queryOptions({
              query: {
                limit: 50,
              },
            }).queryKey,
        });
        await queryClient.refetchQueries({
          queryKey: queries
            .team({ slug: teamSlug })
            .messageBoardPost({ postId })
            .infiniteComments.get.queryOptions({
              query: {
                limit: 50,
              },
            }).queryKey,
        });

        open = false;
        await tick();
        await tick();
        await tick();
        await tick();
        onSuccess();
      },
      onSuccess: async () => {
        queryClient.setQueryData<
          InfiniteData<
            InferOutput["team"][":slug"]["messageBoardPost"][":postId"]["infiniteComments"]["get"]
          >
        >(
          queries
            .team({ slug: teamSlug })
            .messageBoardPost({ postId })
            .infiniteComments.get.queryOptions({
              query: {
                limit: 50,
              },
            }).queryKey,

          (data) => {
            if (!data) return data;

            return {
              pages: data.pages.map((page) => ({
                ...page,
                comments: page.comments.filter((comment) => comment.id !== commentId),
              })),
              pageParams: data.pageParams,
            };
          }
        );
        await queryClient.refetchQueries({
          queryKey: queries
            .team({ slug: teamSlug })
            .messageBoardPost({ postId })
            .infiniteComments.get.queryOptions({
              query: {
                limit: 50,
              },
            }).queryKey,
        });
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
