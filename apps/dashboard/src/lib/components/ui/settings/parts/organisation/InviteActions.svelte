<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Send from "@lucide/svelte/icons/send";
  import Trash from "@lucide/svelte/icons/trash";
  import { m } from "@reintersect/copy/messages";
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
      idle: m.settings_workspace_invite_resend(),
      running: m.settings_workspace_invite_resending(),
      completed: m.settings_workspace_invite_resent(),
      toast: m.settings_workspace_invite_resent_toast(),
      errorToast: m.settings_workspace_invite_resend_failed(),
    },
  }));

  const isRunning = $derived(
    cancelInvitationMutation.isPending || resendAction.status === "running",
  );
  const cancelTooltip = $derived(
    cancelInvitationMutation.isPending
      ? m.settings_workspace_invite_cancelling()
      : m.settings_workspace_invite_cancel(),
  );

  const resendInvitation = () => resendInvitationMutation.mutateAsync({ invitationId });

  const confirmCancel = async () => {
    try {
      await cancelInvitationMutation.mutateAsync({ invitationId });
      cancelDialogOpen = false;
    } catch {
      toast.error(m.settings_workspace_invite_cancel_failed());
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
    aria-label={m.settings_workspace_invite_resend()}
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
          aria-label={m.settings_workspace_invite_cancel()}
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
        <AlertDialog.Title>{m.settings_workspace_invite_cancel_title()}</AlertDialog.Title>
        <AlertDialog.Description>
          {m.settings_workspace_invite_cancel_description()}
        </AlertDialog.Description>
      </AlertDialog.Header>
      <AlertDialog.Footer>
        <AlertDialog.Cancel disabled={cancelInvitationMutation.isPending}
          >{m.settings_workspace_invite_keep()}</AlertDialog.Cancel
        >
        <AlertDialog.Action
          class={buttonVariants({ variant: "destructive" })}
          disabled={cancelInvitationMutation.isPending}
          onclick={confirmCancel}
        >
          {#if cancelInvitationMutation.isPending}
            <LoaderCircle class="mr-2 size-4 animate-spin" />
            {m.common_status_please_wait()}
          {:else}
            {m.settings_workspace_invite_cancel()}
          {/if}
        </AlertDialog.Action>
      </AlertDialog.Footer>
    </AlertDialog.Content>
  </AlertDialog.Root>
</div>
