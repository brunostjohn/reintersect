<script lang="ts">
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Send from "@lucide/svelte/icons/send";
  import Trash from "@lucide/svelte/icons/trash";
  import { m } from "@reintersect/copy/messages";
  import {
    Button,
    DropdownContextMenu,
    ResponsiveDialog,
    useActionFeedback,
  } from "@reintersect/ui";
  import { createMutation } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { toast } from "svelte-sonner";
  import { eq, MemberRPCClient } from "$lib/effect";

  interface Props {
    invitationId: string;
    email: string;
  }

  interface InvitationMutationOptions {
    invitationId: string;
  }

  const { invitationId, email }: Props = $props();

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

<DropdownContextMenu.Root>
  <DropdownContextMenu.ContextOnly>
    <DropdownContextMenu.Button>
      {#snippet child({ props })}
        <Button
          {...props}
          variant="ghost"
          size="icon"
          class="size-11"
          disabled={isRunning}
          aria-label={m.common_a11y_actions_for({ name: email })}
          aria-busy={isRunning}
        >
          {#if isRunning}
            <LoaderCircle class="size-4 animate-spin" />
          {:else}
            <Ellipsis class="size-4" />
          {/if}
        </Button>
      {/snippet}
    </DropdownContextMenu.Button>
  </DropdownContextMenu.ContextOnly>
  <DropdownContextMenu.Content
    dropdownAlign="end"
    mobileAccessibleLabel={m.common_a11y_actions_for({ name: email })}
  >
    <DropdownContextMenu.Item
      disabled={isRunning}
      onSelect={() => { void resendAction.run(resendInvitation).catch(() => undefined); }}
    >
      <Send class="mr-2 size-4" />{m.settings_workspace_invite_resend()}
    </DropdownContextMenu.Item>
    <DropdownContextMenu.Item
      destructive
      disabled={isRunning}
      deferSelectUntilClosed
      onSelect={() => { cancelDialogOpen = true; }}
    >
      <Trash class="mr-2 size-4" />{m.settings_workspace_invite_cancel()}
    </DropdownContextMenu.Item>
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>

<ResponsiveDialog.Root bind:open={cancelDialogOpen} variant="alert">
  <ResponsiveDialog.Content>
    <ResponsiveDialog.Header>
      <ResponsiveDialog.Title>{m.settings_workspace_invite_cancel_title()}</ResponsiveDialog.Title>
      <ResponsiveDialog.Description
        >{m.settings_workspace_invite_cancel_description()}</ResponsiveDialog.Description
      >
    </ResponsiveDialog.Header>
    <ResponsiveDialog.Footer>
      <Button
        variant="outline"
        disabled={cancelInvitationMutation.isPending}
        onclick={() => { cancelDialogOpen = false; }}
      >
        {m.settings_workspace_invite_keep()}
      </Button>
      <Button
        variant="destructive"
        disabled={cancelInvitationMutation.isPending}
        onclick={confirmCancel}
      >
        {#if cancelInvitationMutation.isPending}
          <LoaderCircle class="mr-2 size-4 animate-spin" />{m.common_status_please_wait()}
        {:else}
          {m.settings_workspace_invite_cancel()}
        {/if}
      </Button>
    </ResponsiveDialog.Footer>
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
