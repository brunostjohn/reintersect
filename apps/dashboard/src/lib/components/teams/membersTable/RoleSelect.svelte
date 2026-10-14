<script lang="ts">
  import type { TeamRole } from "@reintersect/database/zero";
  import { m } from "@reintersect/copy/messages";
  import { AlertDialog, buttonVariants, cn, Select } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { memberRoleLabel } from "$lib/components/ui/settings/parts/members/roles";
  import { useZeroMutation } from "$lib/components/zero";

  interface Props {
    value: TeamRole;
    id: string;
    slug: string;
    myRole: TeamRole;
    label?: string;
    class?: string;
    failed?: boolean;
    onchanged?: (role: TeamRole) => void;
  }

  let {
    value,
    id,
    slug,
    myRole,
    label = m.common_labels_role(),
    class: className,
    failed = $bindable(false),
    onchanged,
  }: Props = $props();

  const auth = useAuthContext();
  const isMe = $derived(auth.memberId === id);
  const iAmOwner = $derived(myRole === "owner");

  let confirmTransferOpen = $state(false);

  const updateRole = useZeroMutation(() => ({
    mutator: mutators.teamMember.updateRole,
    settlement: "authoritative",
    errorMessage: m.common_feedback_update_role_failed(),
    onMutate: () => {
      failed = false;
    },
    onError: () => {
      failed = true;
    },
    onSuccess: ({ role }) => {
      confirmTransferOpen = false;
      onchanged?.(role);
    },
  }));

  const isTeamRole = (role: string): role is TeamRole =>
    role === "owner" || role === "admin" || role === "member";

  const changeRole = (role: TeamRole) => {
    void updateRole.mutate({ teamSlug: slug, memberId: id, role });
  };

  const handleValueChange = (nextRole: string) => {
    if (updateRole.isPending || nextRole === value || !isTeamRole(nextRole)) return;

    if (nextRole === "owner") {
      confirmTransferOpen = true;
      return;
    }

    changeRole(nextRole);
  };

  const setConfirmTransferOpen = (next: boolean) => {
    if (!updateRole.isPending) confirmTransferOpen = next;
  };
</script>

<Select.Root
  onValueChange={handleValueChange}
  disabled={isMe || (value === "owner" && !iAmOwner) || updateRole.isPending}
  {value}
  type="single"
>
  <Select.Trigger
    aria-label={label}
    aria-invalid={failed || undefined}
    class={cn(
      "h-8 w-auto max-w-none gap-1.5 overflow-hidden border-0 bg-secondary px-2.5 py-0 text-[13px] font-medium text-secondary-foreground shadow-none transition-colors hover:bg-secondary/80 focus:ring-2 focus:ring-ring focus:ring-offset-0",
      className,
    )}
  >
    <span class="truncate">{memberRoleLabel(value)}</span>
  </Select.Trigger>
  <Select.Content class="w-64" align="end">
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

<AlertDialog.Root bind:open={() => confirmTransferOpen, setConfirmTransferOpen}>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>{m.circles_members_transfer_title()}</AlertDialog.Title>
      <AlertDialog.Description>
        {m.circles_members_transfer_description()}
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel disabled={updateRole.isPending}>
        {m.common_actions_cancel()}
      </AlertDialog.Cancel>
      <AlertDialog.Action
        class={buttonVariants({ variant: "destructive" })}
        disabled={updateRole.isPending}
        onclick={() => changeRole("owner")}
      >
        {m.circles_members_transfer_action()}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
