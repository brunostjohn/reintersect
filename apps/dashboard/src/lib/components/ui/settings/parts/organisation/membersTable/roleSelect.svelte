<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { cn, Select } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useZero } from "$lib/components/zero";
  import { standardErrorHandler, standardErrorHandlerFactory } from "$lib/utils";

  interface Props {
    value: QueryResultType<typeof queries.orgs.orgMembers>[number]["role"];
    id: string;
    onSuccess?: () => void;
  }

  const { value, id, onSuccess }: Props = $props();

  const handleValueChange = (value: string) => {
    mutate(value as "admin" | "member");
  };

  const auth = useAuthContext();
  const isMe = $derived(auth.memberId === id);
  const z = useZero();
  let isUpdating = $state(false);

  const mutate = async (role: "admin" | "member") => {
    const { client, server } = z.mutate(
      mutators.org.setMemberRole({
        memberId: id,
        role,
      }),
    );

    isUpdating = true;

    try {
      await client;
    } catch (error) {
      standardErrorHandler(m.common_feedback_update_role_failed(), error);
    } finally {
      isUpdating = false;
      onSuccess?.();
    }

    server.catch(standardErrorHandlerFactory(m.common_feedback_update_role_failed()));
  };
</script>

<Select.Root
  onValueChange={handleValueChange}
  disabled={value === "owner" || isMe || isUpdating}
  {value}
  type="single"
>
  <Select.Trigger
    class="w-full max-w-48 justify-between overflow-hidden !text-primary transition-all"
  >
    <div class="flex items-center justify-between overflow-hidden">
      <p class="w-32 max-w-32 overflow-hidden text-ellipsis whitespace-nowrap text-left">
        {value.charAt(0).toUpperCase() + value.slice(1)}
      </p>
      <LoaderCircle
        class={cn("ml-2 size-4 animate-spin transition-opacity", {
          "opacity-0": !isUpdating,
        })}
      />
    </div>
  </Select.Trigger>
  <Select.Content class="bg-opacity-0 backdrop-blur-xl backdrop-saturate-150">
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
