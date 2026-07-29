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
  import { Effect } from "effect";
  import { toast } from "svelte-sonner";
  import { eq, MemberRPCClient } from "$lib/effect";

  interface Props {
    invitationId: string;
  }

  interface InvitationMutationOptions {
    invitationId: string;
  }

  const { invitationId }: Props = $props();
  let cancelDialogOpen = $state(false);
  let cancelTooltipOpen = $state(false);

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
    cancelInvitationMutation.isPending || resendAction.status === "running",
  );
  const cancelTooltip = $derived(
    cancelInvitationMutation.isPending ? "Cancelling invite" : "Cancel invite",
  );

  const resendInvitation = () => resendInvitationMutation.mutateAsync({ invitationId });

  const confirmCancel = async () => {
    try {
      await cancelInvitationMutation.mutateAsync({ invitationId });
      cancelDialogOpen = false;
    } catch {
      toast.error("Failed to cancel invitation");
    }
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

  <Tooltip.Root bind:open={cancelTooltipOpen}>
    <Tooltip.Trigger>
      {#snippet child({ props: triggerProps })}
        <Button
          {...triggerProps}
          variant="ghost"
          size="icon"
          class="size-8 p-0 text-destructive hover:text-destructive"
          disabled={isRunning}
          aria-label="Cancel invite"
          onclick={() => {
            cancelTooltipOpen = false;
            cancelDialogOpen = true;
          }}
        >
          <Trash class="size-4" />
        </Button>
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Content>{cancelTooltip}</Tooltip.Content>
  </Tooltip.Root>

  <AlertDialog.Root bind:open={cancelDialogOpen}>
    <AlertDialog.Content>
      <AlertDialog.Header>
        <AlertDialog.Title>Cancel invite?</AlertDialog.Title>
        <AlertDialog.Description>
          This will revoke the pending invite. They will no longer be able to join without being
          re-invited.
        </AlertDialog.Description>
      </AlertDialog.Header>
      <AlertDialog.Footer>
        <AlertDialog.Cancel disabled={cancelInvitationMutation.isPending}
          >Keep invite</AlertDialog.Cancel
        >
        <AlertDialog.Action
          class={buttonVariants({ variant: "destructive" })}
          disabled={cancelInvitationMutation.isPending}
          onclick={confirmCancel}
        >
          {#if cancelInvitationMutation.isPending}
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
