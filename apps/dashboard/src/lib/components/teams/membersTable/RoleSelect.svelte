<script lang="ts">
  import type { TeamRole } from "@reintersect/database/zero";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { AlertDialog, buttonVariants, cn, Select } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useZero } from "$lib/components/zero";
  import { standardErrorHandler, standardErrorHandlerFactory } from "$lib/utils";

  interface Props {
    class?: string;
    value: TeamRole;
    id: string;
    slug: string;
    myRole: TeamRole;
  }

  const { class: className, value, id, slug, myRole }: Props = $props();

  const auth = useAuthContext();
  const isMe = $derived(auth.memberId === id);
  const iAmOwner = $derived(myRole === "owner");

  const z = useZero();
  let isUpdating = $state(false);
  let confirmTransferOpen = $state(false);
  let pendingNewOwnerRole = $state<string | null>(null);

  const handleValueChange = async (newRole: string) => {
    if (isUpdating) return;

    if (newRole === "owner") {
      pendingNewOwnerRole = newRole;
      confirmTransferOpen = true;
      return;
    }

    await executeRoleChange(newRole);
  };

  const executeRoleChange = async (newRole: string) => {
    isUpdating = true;

    const { client, server } = z.mutate(
      mutators.teamMember.updateRole({
        teamSlug: slug,
        memberId: id,
        role: newRole as TeamRole,
      }),
    );
    server.catch(standardErrorHandlerFactory(m.common_feedback_update_role_failed()));

    try {
      await client;
    } catch (error) {
      standardErrorHandler(m.common_feedback_update_role_failed(), error);
    }
    isUpdating = false;
  };

  const confirmTransfer = async () => {
    if (!pendingNewOwnerRole) return;
    await executeRoleChange(pendingNewOwnerRole);
    pendingNewOwnerRole = null;
    confirmTransferOpen = false;
  };
</script>

<Select.Root
  onValueChange={handleValueChange}
  disabled={isMe || (value === "owner" && !iAmOwner) || isUpdating}
  {value}
  type="single"
>
  <Select.Trigger
    class={cn(
      "h-8 w-full max-w-36 justify-between overflow-hidden border-0 bg-secondary px-2.5 py-0 text-[13px] text-secondary-foreground shadow-none transition-colors hover:bg-secondary/80 focus:ring-2 focus:ring-ring focus:ring-offset-0",
      className,
    )}
  >
    <div class="flex items-center justify-between overflow-hidden">
      <p class="w-24 max-w-24 overflow-hidden text-ellipsis whitespace-nowrap text-left">
        {value.charAt(0).toUpperCase() + value.slice(1)}
      </p>
      <LoaderCircle
        class={cn("ml-2 size-3.5 animate-spin transition-opacity", {
          "opacity-0": !isUpdating,
        })}
      />
    </div>
  </Select.Trigger>
  <Select.Content class="w-64 rounded-[10px] shadow-lg">
    {#if iAmOwner}
      <Select.Item value="owner">
        <div class="flex flex-col justify-start gap-1 text-left">
          <span class="text-primary">{m.common_labels_owner()}</span>
          <p class="text-xs text-muted-foreground">{m.circles_members_role_owner_description()}</p>
        </div>
      </Select.Item>
    {/if}
    <Select.Item value="admin">
      <div class="flex flex-col justify-start gap-1 text-left">
        <span class="text-primary">{m.common_labels_admin()}</span>
        <p class="text-xs text-muted-foreground">{m.circles_members_role_admin_description()}</p>
      </div>
    </Select.Item>
    <Select.Item value="member">
      <div class="flex flex-col justify-start gap-1 text-left">
        <span class="text-primary">{m.common_labels_member()}</span>
        <p class="text-xs text-muted-foreground">{m.circles_members_role_member_description()}</p>
      </div>
    </Select.Item>
  </Select.Content>
</Select.Root>

<AlertDialog.Root bind:open={confirmTransferOpen}>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>{m.circles_members_transfer_title()}</AlertDialog.Title>
      <AlertDialog.Description>
        {m.circles_members_transfer_description()}
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel
        disabled={isUpdating}
        onclick={() => {
          pendingNewOwnerRole = null;
        }}
        >{m.common_actions_cancel()}</AlertDialog.Cancel
      >
      <AlertDialog.Action
        class={buttonVariants({ variant: "destructive" })}
        disabled={isUpdating}
        onclick={confirmTransfer}
      >
        {#if isUpdating}
          <LoaderCircle class="mr-2 size-4 animate-spin" />
        {/if}
        {m.circles_members_transfer_action()}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
