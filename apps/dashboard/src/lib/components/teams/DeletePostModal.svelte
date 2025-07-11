<script lang="ts">
  import { Button, mergeProps, Dialog, Dropdown, Tooltip } from "@reintersect/ui";
  import { Ellipsis, LoaderCircle, Trash } from "@reintersect/ui/icons";
  import { eden } from "$lib/backendClient";
  import { createDeletePostMutation } from "./messageBoardPostActions";
  import { useQueryClient } from "@tanstack/svelte-query";

  interface Props {
    postId: string;
    teamSlug: string;
  }

  const { postId, teamSlug }: Props = $props();

  let dialogOpen = $state(false);

  const queryClient = useQueryClient();
  const deletePostMutation = createDeletePostMutation(
    queryClient,
    () => ({
      teamSlug,
      postId,
    }),
    () => (dialogOpen = false)
  );
</script>

<Dialog.Root bind:open={dialogOpen}>
  <Dialog.Trigger>
    {#snippet child({ props: dialogTriggerProps })}
      <Dropdown.Item {...dialogTriggerProps} closeOnSelect={false}>
        <Trash class="mr-2 size-4" />
        <span>Delete</span>
      </Dropdown.Item>
    {/snippet}
  </Dialog.Trigger>
  <Dialog.Content
    escapeKeydownBehavior={$deletePostMutation.isPending ? "ignore" : "close"}
    interactOutsideBehavior={$deletePostMutation.isPending ? "ignore" : "close"}
  >
    <Dialog.Title>Are you sure you want to delete this post?</Dialog.Title>
    <Dialog.Description>
      This action cannot be undone. You will not be able to recover this post.
    </Dialog.Description>
    <Dialog.Footer class="mt-4 flex flex-col gap-2 md:flex-row">
      {#if !$deletePostMutation.isPending}
        <Button
          variant="outline"
          onclick={() => (dialogOpen = false)}
          disabled={$deletePostMutation.isPending}
          class="">Cancel</Button
        >
      {/if}
      <Button
        variant="destructive"
        onclick={() => $deletePostMutation.mutate()}
        disabled={$deletePostMutation.isPending}
      >
        {#if $deletePostMutation.isPending}
          <LoaderCircle class="size-4 animate-spin" /> Please wait...
        {:else}
          Delete
        {/if}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
