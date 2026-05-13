<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Send from "@lucide/svelte/icons/send";
  import Trash from "@lucide/svelte/icons/trash";
  import {
    AlertDialog,
    AsyncActionButton,
    Button,
    buttonVariants,
    Tooltip,
    useActionFeedback,
  } from "@reintersect/ui";
  import { createMutation } from "@tanstack/svelte-query";
  import { Duration, Effect } from "effect";
  import { eq, MemberRPCClient } from "$lib/effect";

  interface Props {
    invitationId: string;
  }

  interface InvitationMutationOptions {
    invitationId: string;
  }

  const { invitationId }: Props = $props();
  let cancelDialogOpen = $state(false);

  const cancelInvitationMutation = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* ({ invitationId: id }: InvitationMutationOptions) {
        const client = yield* MemberRPCClient;
        return yield* client.CancelInvitation({ invitationId: id });
      }),
    }),
  );

  const resendInvitationMutation = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* ({ invitationId: id }: InvitationMutationOptions) {
        const client = yield* MemberRPCClient;
        return yield* client.ResendInvitation({ invitationId: id });
      }),
    }),
  );

  const cancelAction = useActionFeedback(() => ({
    tooltips: {
      idle: "Cancel invite",
      running: "Cancelling invite",
      completed: "Invite cancelled",
      toast: "Invitation cancelled",
      errorToast: "Failed to cancel invitation",
    },
  }));

  const resendAction = useActionFeedback(() => ({
    tooltips: {
      idle: "Resend invite",
      running: "Resending invite",
      completed: "Invite resent",
      toast: "Invitation resent",
      errorToast: "Failed to resend invitation",
    },
  }));

  const isRunning = $derived(
    cancelAction.status === "running" || resendAction.status === "running",
  );

  const resendInvitation = () => resendInvitationMutation.mutateAsync({ invitationId });

  const confirmCancel = async () => {
    await cancelAction.run(() => cancelInvitationMutation.mutateAsync({ invitationId }));
    cancelDialogOpen = false;
  };
</script>

<div class="flex justify-end gap-1">
  <AsyncActionButton
    feedback={resendAction}
    run={resendInvitation}
    size="icon"
    class="size-8 p-0"
    disabled={isRunning}
    aria-label="Resend invite"
  >
    <Send class="size-4" />
  </AsyncActionButton>

  <AlertDialog.Root bind:open={cancelDialogOpen}>
    <Tooltip.Root>
      <Tooltip.Trigger>
        {#snippet child({ props: triggerProps })}
          <Button
            {...triggerProps}
            variant="ghost"
            size="icon"
            class="size-8 p-0 text-red-400 hover:text-red-400"
            disabled={isRunning}
            aria-label="Cancel invite"
            onclick={() => (cancelDialogOpen = true)}
          >
            <Trash class="size-4" />
          </Button>
        {/snippet}
      </Tooltip.Trigger>
      <Tooltip.Content>{cancelAction.tooltip}</Tooltip.Content>
    </Tooltip.Root>

    <AlertDialog.Content>
      <AlertDialog.Header>
        <AlertDialog.Title>Cancel invite?</AlertDialog.Title>
        <AlertDialog.Description>
          This will revoke the pending invite. They will no longer be able to join without being
          re-invited.
        </AlertDialog.Description>
      </AlertDialog.Header>
      <AlertDialog.Footer>
        <AlertDialog.Cancel disabled={cancelAction.status === "running"}
          >Keep invite</AlertDialog.Cancel
        >
        <AlertDialog.Action
          class={buttonVariants({ variant: "destructive" })}
          disabled={cancelAction.status === "running"}
          onclick={confirmCancel}
        >
          {#if cancelAction.status === "running"}
            <LoaderCircle class="mr-2 size-4 animate-spin" />
            Please wait...
          {:else}
            Cancel invite
          {/if}
        </AlertDialog.Action>
      </AlertDialog.Footer>
    </AlertDialog.Content>
  </AlertDialog.Root>
</div>
