<script lang="ts">
  import { cn, Select } from "@reintersect/ui";
  import { LoaderCircle } from "@reintersect/ui/icons";
  import { createMutation, useQueryClient } from "@tanstack/svelte-query";
  import { toast } from "svelte-sonner";
  import { captureException } from "@sentry/sveltekit";
  import { edenRaw, queries } from "$lib/backendClient";
  import { reactiveQueryArgs, useSession } from "$lib/hooks";

  interface Props {
    value: "admin" | "member";
    id: string;
    limit: number;
    page: number;
    search: string;
  }

  const { value, id, limit, page, search }: Props = $props();

  const handleValueChange = (value: string) => {
    $updateRoleMutation.mutateAsync({ id, role: value as "admin" | "member" });
  };

  const session = useSession();
  const { member } = $derived(session);
  const isMe = $derived(member?.id === id);

  const queryClient = useQueryClient();

  const updateRoleMutation = createMutation(
    reactiveQueryArgs(() => ({
      mutationFn: async ({ id, role }: { id: string; role: "admin" | "member" }) => {
        const { data, error } = await edenRaw.member({ id }).patch(
          { role },
          {
            headers: {
              transformed: true,
            },
          }
        );
        if (error) throw error;
        return data;
      },
      onSuccess: async () => {
        await queryClient.invalidateQueries({
          queryKey: queries.workspace.members.get.queryOptions({
            query: { limit, page, search },
          }).queryKey,
        });
        await queryClient.refetchQueries({
          queryKey: queries.workspace.members.get.queryOptions({
            query: { limit, page, search },
          }).queryKey,
        });
      },
      onError: (e) => {
        captureException(e);
        toast.error("Failed to update role");
      },
    }))
  );
</script>

<Select.Root
  onValueChange={handleValueChange}
  disabled={isMe || $updateRoleMutation.isPending}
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
          "opacity-0": !$updateRoleMutation.isPending,
        })}
      />
    </div>
  </Select.Trigger>
  <Select.Content class="bg-opacity-0 backdrop-blur-xl backdrop-saturate-150">
    <Select.Item value="admin">
      <div class="flex flex-col justify-start gap-1 text-left">
        <span class="text-primary">Admin</span>
        <p class="text-xs text-muted-foreground">Can manage your workspace</p>
      </div>
    </Select.Item>
    <Select.Item value="member">
      <div class="flex flex-col justify-start gap-1 text-left">
        <span class="text-primary">Member</span>
        <p class="text-xs text-muted-foreground">Can view your workspace</p>
      </div>
    </Select.Item>
  </Select.Content>
</Select.Root>
