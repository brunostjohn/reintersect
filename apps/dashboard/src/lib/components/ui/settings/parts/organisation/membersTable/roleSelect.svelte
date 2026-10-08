<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { cn, Select } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useZeroMutation } from "$lib/components/zero";

  interface Props {
    value: QueryResultType<typeof queries.orgs.orgMembers>[number]["role"];
    id: string;
    class?: string;
    "aria-describedby"?: string;
  }

  const { value, id, class: className, "aria-describedby": describedBy }: Props = $props();

  const auth = useAuthContext();
  const isMe = $derived(auth.memberId === id);
  const errorId = $props.id();
  let failed = $state(false);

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
    aria-label={m.common_labels_role()}
    aria-describedby={[describedBy, failed ? errorId : undefined].filter(Boolean).join(" ") || undefined}
    aria-invalid={failed || undefined}
    class={cn("w-full max-w-48 justify-between overflow-hidden !text-primary transition-all", className)}
  >
    <div class="flex items-center justify-between overflow-hidden">
      <p class="w-32 max-w-32 overflow-hidden text-ellipsis whitespace-nowrap text-left">
        {value.charAt(0).toUpperCase() + value.slice(1)}
      </p>
      <LoaderCircle
        class={cn("ml-2 size-4 animate-spin transition-opacity", {
          "opacity-0": !updateRole.isPending,
        })}
      />
    </div>
  </Select.Trigger>
  <Select.Content>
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

{#if failed}
  <p id={errorId} role="alert" class="mt-2 text-sm text-destructive">
    {m.settings_workspace_members_role_update_failed()}
  </p>
{/if}
