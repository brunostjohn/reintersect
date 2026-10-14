<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { cn, Select } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { memberRoleLabel } from "$lib/components/ui/settings/parts/members/roles";
  import { useZeroMutation } from "$lib/components/zero";

  interface Props {
    value: string;
    id: string;
    label?: string;
    class?: string;
    failed?: boolean;
    showError?: boolean;
    "aria-describedby"?: string;
    onchanged?: (role: string) => void;
  }

  let {
    value,
    id,
    label = m.common_labels_role(),
    class: className,
    failed = $bindable(false),
    showError = true,
    "aria-describedby": describedBy,
    onchanged,
  }: Props = $props();

  const auth = useAuthContext();
  const isMe = $derived(auth.memberId === id);
  const errorId = $props.id();

  const updateRole = useZeroMutation(() => ({
    mutator: mutators.org.setMemberRole,
    settlement: "authoritative",
    errorMessage: m.common_feedback_update_role_failed(),
    onMutate: () => {
      failed = false;
    },
    onError: () => {
      failed = true;
    },
    onSuccess: ({ role }) => {
      onchanged?.(role);
    },
  }));

  const handleValueChange = (nextRole: string) => {
    if (value === "owner" || isMe || updateRole.isPending || nextRole === value) return;
    if (nextRole !== "admin" && nextRole !== "member") return;

    void updateRole.mutate({ memberId: id, role: nextRole });
  };
</script>

<Select.Root
  onValueChange={handleValueChange}
  disabled={value === "owner" || isMe || updateRole.isPending}
  {value}
  type="single"
>
  <Select.Trigger
    aria-label={label}
    aria-describedby={[describedBy, failed && showError ? errorId : undefined].filter(Boolean).join(" ") || undefined}
    aria-invalid={failed || undefined}
    class={cn(
      "h-8 w-auto max-w-none gap-1.5 overflow-hidden border-0 bg-secondary px-2.5 py-0 text-[13px] font-medium text-secondary-foreground shadow-none transition-colors hover:bg-secondary/80 focus:ring-2 focus:ring-ring focus:ring-offset-0",
      className,
    )}
  >
    <span class="truncate">{memberRoleLabel(value)}</span>
  </Select.Trigger>
  <Select.Content class="w-64" align="end">
    <Select.Item value="admin">
      <div class="flex flex-col justify-start gap-1 text-left">
        <span class="text-primary">{m.common_labels_admin()}</span>
        <p class="text-xs text-muted-foreground">
          {m.settings_workspace_members_role_admin_description()}
        </p>
      </div>
    </Select.Item>
    <Select.Item value="member">
      <div class="flex flex-col justify-start gap-1 text-left">
        <span class="text-primary">{m.common_labels_member()}</span>
        <p class="text-xs text-muted-foreground">
          {m.settings_workspace_members_role_member_description()}
        </p>
      </div>
    </Select.Item>
  </Select.Content>
</Select.Root>

{#if failed && showError}
  <p id={errorId} role="alert" class="mt-2 text-[13px] text-destructive">
    {m.settings_workspace_members_role_update_failed()}
  </p>
{/if}
