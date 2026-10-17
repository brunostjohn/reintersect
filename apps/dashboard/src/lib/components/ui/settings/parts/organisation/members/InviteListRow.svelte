<script lang="ts">
  import type { WorkspaceInviteRowData } from "./types";
  import LoaderCircleIcon from "@lucide/svelte/icons/loader-circle";
  import Mail from "@lucide/svelte/icons/mail";
  import Send from "@lucide/svelte/icons/send";
  import Trash from "@lucide/svelte/icons/trash";
  import { m } from "@reintersect/copy/messages";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import {
    Button,
    cn,
    DropdownContextMenu,
    ResponsiveDialog,
    useActionFeedback,
  } from "@reintersect/ui";
  import { createMutation } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { Check, Ellipsis, LoaderCircle, X } from "lucide";
  import { MorphIcon } from "morphicons/svelte";
  import { toast } from "svelte-sonner";
  import { memberRoleLabel } from "$lib/components/ui/settings/parts/members/roles";
  import { eq, MemberRPCClient } from "$lib/effect";
  import { inviteExpiryLabel } from "./inviteExpiry";

  interface Props {
    invitation: WorkspaceInviteRowData;
    divided: boolean;
    now: number;
    oncancelled: (invitationId: string) => void;
    onresent: (invitationId: string) => void;
  }

  interface InvitationMutationOptions {
    readonly invitationId: string;
  }

  interface InvitationMutationResult {
    readonly id: string;
  }

  const { invitation, divided, now, oncancelled, onresent }: Props = $props();

  const MENU_ICONS = { idle: Ellipsis, running: LoaderCircle, completed: Check, failed: X };

  let cancelDialogOpen = $state(false);

  const cancelMutation = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* ({ invitationId }: InvitationMutationOptions) {
        const client = yield* MemberRPCClient;

        return yield* client.CancelInvitation({ invitationId });
      }),
      onSuccess: (
        _result: InvitationMutationResult,
        { invitationId }: InvitationMutationOptions,
      ) => {
        cancelDialogOpen = false;
        oncancelled(invitationId);
      },
      onError: () => {
        toast.error(m.settings_workspace_invite_cancel_failed());
      },
    }),
  );

  const resendMutation = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* ({ invitationId }: InvitationMutationOptions) {
        const client = yield* MemberRPCClient;

        return yield* client.ResendInvitation({ invitationId });
      }),
      onSuccess: (
        _result: InvitationMutationResult,
        { invitationId }: InvitationMutationOptions,
      ) => {
        onresent(invitationId);
        toast.success(m.settings_workspace_invite_resent_toast());
      },
    }),
  );

  const resendFeedback = useActionFeedback(() => ({
    tooltips: {
      idle: m.settings_workspace_invite_resend(),
      running: m.settings_workspace_invite_resending(),
      completed: m.settings_workspace_invite_resent(),
      errorToast: m.settings_workspace_invite_resend_failed(),
    },
  }));

  const inviterName = $derived(invitation.user ? userDisplayName(invitation.user) : undefined);
  const busy = $derived(cancelMutation.isPending || resendFeedback.running);
  const menuStatus = $derived(resendFeedback.status);

  const resend = () => {
    void resendFeedback
      .run(() => resendMutation.mutateAsync({ invitationId: invitation.id }))
      .catch(() => undefined);
  };

  const setCancelDialogOpen = (next: boolean) => {
    if (!cancelMutation.isPending) cancelDialogOpen = next;
  };
</script>

<!-- biome-ignore lint/a11y/useSemanticElements: virtual list row wrappers sit between the list and its rows -->
<div
  role="listitem"
  class={cn("@container/invite-row", divided && "border-t border-border/70")}
  data-invite-row={invitation.id}
>
  <DropdownContextMenu.Root>
    <DropdownContextMenu.Area>
      <div class="flex items-center gap-3 px-4 py-3 @sm:px-5">
        <span
          class="flex size-8 shrink-0 items-center justify-center rounded-md border border-border/70 text-muted-foreground"
          aria-hidden="true"
        >
          <Mail class="size-4" />
        </span>

        <div class="flex min-w-0 flex-1 flex-col gap-0.5">
          <p class="truncate text-sm font-medium">{invitation.email}</p>
          <p
            class="flex min-w-0 items-center gap-1.5 overflow-hidden text-[13px] text-muted-foreground"
          >
            <span class="shrink-0 whitespace-nowrap">
              {memberRoleLabel(invitation.role ?? "member")}
            </span>
            {#if inviterName}
              <span class="shrink-0" aria-hidden="true">·</span>
              <span class="min-w-0 truncate">
                {m.settings_workspace_invite_row_invited_by({ name: inviterName })}
              </span>
            {/if}
            <span class="shrink-0" aria-hidden="true">·</span>
            <span class="shrink-0 whitespace-nowrap">
              {inviteExpiryLabel(invitation.expiresAt, now)}
            </span>
          </p>
        </div>

        <DropdownContextMenu.Button>
          {#snippet child({ props })}
            <Button
              {...props}
              variant="ghost"
              size="icon"
              class="size-8 shrink-0 text-muted-foreground"
              aria-label={m.common_a11y_actions_for({ name: invitation.email })}
              aria-busy={busy || undefined}
            >
              <MorphIcon
                icon={MENU_ICONS[menuStatus]}
                spring="snappy"
                reducedMotion="user"
                class={cn(
                  "size-4 transition-colors",
                  menuStatus === "running" && "animate-spin",
                  menuStatus === "completed" && "text-green-600 dark:text-green-400",
                  menuStatus === "failed" && "text-destructive",
                )}
              />
            </Button>
          {/snippet}
        </DropdownContextMenu.Button>
      </div>
    </DropdownContextMenu.Area>

    <DropdownContextMenu.Content dropdownAlign="end" mobileAccessibleLabel={invitation.email}>
      <DropdownContextMenu.Item disabled={busy} onSelect={resend}>
        <Send class="mr-2 size-4" />
        <span>{m.settings_workspace_invite_resend()}</span>
      </DropdownContextMenu.Item>
      <DropdownContextMenu.Separator />
      <DropdownContextMenu.Item
        destructive
        disabled={busy}
        deferSelectUntilClosed
        onSelect={() => {
          cancelDialogOpen = true;
        }}
      >
        <Trash class="mr-2 size-4" />
        <span>{m.settings_workspace_invite_cancel()}</span>
      </DropdownContextMenu.Item>
    </DropdownContextMenu.Content>
  </DropdownContextMenu.Root>
</div>

<ResponsiveDialog.Root
  variant="alert"
  bind:open={() => cancelDialogOpen, setCancelDialogOpen}
  drawerDismissible={!cancelMutation.isPending}
>
  <ResponsiveDialog.Content>
    <ResponsiveDialog.Header>
      <ResponsiveDialog.Title>{m.settings_workspace_invite_cancel_title()}</ResponsiveDialog.Title>
      <ResponsiveDialog.Description class="[overflow-wrap:anywhere]">
        {m.settings_workspace_invite_cancel_description({ email: invitation.email })}
      </ResponsiveDialog.Description>
    </ResponsiveDialog.Header>
    <ResponsiveDialog.Footer>
      <Button
        variant="outline"
        disabled={cancelMutation.isPending}
        onclick={() => {
          cancelDialogOpen = false;
        }}
      >
        {m.settings_workspace_invite_keep()}
      </Button>
      <Button
        variant="destructive"
        disabled={cancelMutation.isPending}
        onclick={() => cancelMutation.mutate({ invitationId: invitation.id })}
      >
        {#if cancelMutation.isPending}
          <LoaderCircleIcon class="mr-2 size-4 animate-spin" />
        {/if}
        {m.settings_workspace_invite_cancel()}
      </Button>
    </ResponsiveDialog.Footer>
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
