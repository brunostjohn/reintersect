<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { AlertDialog, buttonVariants, Dropdown } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { useZero } from "$lib/components/zero";
  import { standardErrorHandler, standardErrorHandlerFactory } from "$lib/utils";

  interface Props {
    id: string;
    open: boolean;
    onSuccess?: () => void;
  }

  let { id, open = $bindable(), onSuccess }: Props = $props();

  let openDeleteDialog = $state(false);

  const z = useZero();
  let isMutating = $state(false);
  const mutate = async () => {
    const { client, server } = z.mutate(
      mutators.org.removeMember({
        memberId: id,
      }),
    );

    isMutating = true;

    try {
      await client;
    } catch (error) {
      standardErrorHandler(m.common_feedback_remove_member_failed(), error);
    } finally {
      openDeleteDialog = false;
      onSuccess?.();
      isMutating = false;
    }

    server.catch(standardErrorHandlerFactory(m.common_feedback_remove_member_failed()));
  };
</script>

<AlertDialog.Root bind:open={openDeleteDialog}>
  <AlertDialog.Trigger>
    {#snippet child({ props })}
      <Dropdown.Item {...props} closeOnSelect={!open} class="text-destructive"
        >{m.common_actions_remove_member()}</Dropdown.Item
      >
    {/snippet}
  </AlertDialog.Trigger>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>{m.common_feedback_are_you_absolutely_sure()}</AlertDialog.Title>
      <AlertDialog.Description>
        {m.settings_workspace_members_remove_description()}
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel onclick={() => (open = false)} disabled={isMutating}>
        {m.common_actions_cancel()}
      </AlertDialog.Cancel>
      <AlertDialog.Action
        class={buttonVariants({ variant: "destructive" })}
        disabled={isMutating}
        onclick={() => mutate()}
      >
        {#if isMutating}
          <LoaderCircle class="mr-2 size-4 animate-spin" />
          {m.common_status_please_wait()}
        {:else}
          {m.common_actions_continue()}
        {/if}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
