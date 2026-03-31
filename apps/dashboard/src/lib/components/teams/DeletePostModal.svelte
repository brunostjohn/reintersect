<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Trash from "@lucide/svelte/icons/trash";
  import { mutators } from "@reintersect/backend/zero";
  import { Button, Dialog, Dropdown } from "@reintersect/ui";
  import { toast } from "svelte-sonner";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { useZero } from "$lib/components/zero";
  import { dev } from "$lib/utils";

  interface Props {
    postId: string;
    teamSlug: string;
  }

  const { postId, teamSlug }: Props = $props();

  let dialogOpen = $state(false);
  let isPending = $state(false);

  const z = useZero();

  const handleDelete = async () => {
    isPending = true;

    try {
      const { client, server } = z.mutate(
        mutators.post.delete({
          postId,
          teamSlug,
        }),
      );

      await client;

      server.catch((e) => {
        toast.error("Failed to delete conversation", {
          description: dev ? JSON.stringify(e) : "Please try again later.",
        });
      });

      dialogOpen = false;

      toast.success("Conversation deleted!");
      goto(resolve(`/circles/${teamSlug}`));
    } catch (error) {
      toast.error("Failed to delete conversation", {
        description: dev ? JSON.stringify(error) : "Please try again later.",
      });
    } finally {
      isPending = false;
    }
  };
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
    escapeKeydownBehavior={isPending ? "ignore" : "close"}
    interactOutsideBehavior={isPending ? "ignore" : "close"}
  >
    <Dialog.Title>Are you sure you want to delete this conversation?</Dialog.Title>
    <Dialog.Description>
      This action cannot be undone. You will not be able to recover this conversation.
    </Dialog.Description>
    <Dialog.Footer class="mt-4 flex flex-col gap-2 md:flex-row">
      {#if !isPending}
        <Button variant="outline" onclick={() => (dialogOpen = false)} disabled={isPending} class=""
          >Cancel</Button
        >
      {/if}
      <Button variant="destructive" onclick={handleDelete} disabled={isPending}>
        {#if isPending}
          <LoaderCircle class="size-4 animate-spin" />
          Please wait...
        {:else}
          Delete
        {/if}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
