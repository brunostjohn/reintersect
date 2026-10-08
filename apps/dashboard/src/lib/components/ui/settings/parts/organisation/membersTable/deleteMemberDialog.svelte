<script lang="ts">
  import type { WorkspaceMemberDetails } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { Button, ResponsiveDialog } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { useZeroMutation } from "$lib/components/zero";

  interface Props {
    member: WorkspaceMemberDetails;
    open: boolean;
    onSuccess?: () => void;
  }

  let { member, open = $bindable(), onSuccess }: Props = $props();

  let failed = $state(false);
  const remove = useZeroMutation(() => ({
    mutator: mutators.org.removeMember,
    settlement: "authoritative",
    errorMessage: m.common_feedback_remove_member_failed(),
    onMutate: () => {
      failed = false;
    },
    onError: () => {
      failed = true;
    },
    onSuccess: () => {
      open = false;
      onSuccess?.();
    },
  }));
</script>

<ResponsiveDialog.Root
  variant="alert"
  bind:open={() => open, (nextOpen) => { if (!remove.isPending) open = nextOpen; }}
  drawerDismissible={!remove.isPending}
>
  <ResponsiveDialog.Content
    dialogOnEscapeKeydown={(event) => { if (remove.isPending) event.preventDefault(); }}
  >
    <ResponsiveDialog.Header>
      <ResponsiveDialog.Title class="[overflow-wrap:anywhere]">
        {m.settings_workspace_members_remove_title({ name: userDisplayName(member.user) })}
      </ResponsiveDialog.Title>
      <ResponsiveDialog.Description>
        {m.settings_workspace_members_remove_description()}
      </ResponsiveDialog.Description>
      {#if failed}
        <p role="alert" class="text-sm text-destructive">
          {m.settings_workspace_members_removal_failed()}
        </p>
      {/if}
    </ResponsiveDialog.Header>
    <ResponsiveDialog.Footer>
      <Button variant="outline" disabled={remove.isPending} onclick={() => { open = false; }}>
        {m.common_actions_cancel()}
      </Button>
      <Button
        variant="destructive"
        disabled={remove.isPending}
        onclick={() => { if (!remove.isPending) void remove.mutate({ memberId: member.id }); }}
      >
        {#if remove.isPending}
          <LoaderCircle class="mr-2 size-4 animate-spin" />
          {m.common_status_please_wait()}
        {:else}
          {m.common_actions_remove_member()}
        {/if}
      </Button>
    </ResponsiveDialog.Footer>
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
