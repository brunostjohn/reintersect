<script lang="ts">
  import { cn, Select } from "@reintersect/ui";
  import { LoaderCircle } from "@reintersect/ui/icons";
  import { eden } from "$lib/backendClient";
  import { reactiveQueryArgs, useSession } from "$lib/hooks";

  interface Props {
    value: "Owner" | "Admin" | "Member";
    id: string;
    teamMemberId: string;
    slug: string;
    limit: number;
    page: number;
  }

  const { value, id, teamMemberId, slug, limit, page }: Props = $props();

  const handleValueChange = (value: string) => {
    $updateRoleMutation.mutate(
      { role: value as "Admin" | "Member" },
      {
        onSuccess: async () => {
          await utils.team({ slug }).members.get.invalidate({ limit, page });
          await utils.team({ slug }).members.get.refetch({ limit, page });
        },
        success: true,
      }
    );
  };

  const session = useSession();
  const { member } = $derived(session);
  const isMe = $derived(member?.id === id);

  const utils = eden.getUtils();

  const updateRoleMutation = eden
    .team(reactiveQueryArgs(() => ({ slug })))
    .members(reactiveQueryArgs(() => ({ teamMemberId })))
    .patch.createMutation({
      onSuccess: async () => {
        await utils.team({ slug }).members.get.invalidate({ limit, page });
        await utils.team({ slug }).members.get.refetch({ limit, page });
      },
    });
</script>

<Select.Root
  onValueChange={handleValueChange}
  disabled={isMe || value === "Owner" || $updateRoleMutation.isPending}
  {value}
  type="single"
>
  <Select.Trigger
    class="!text-primary w-full max-w-48 justify-between overflow-hidden transition-all"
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
    <Select.Item value="Admin">
      <div class="flex flex-col justify-start gap-1 text-left">
        <span class="text-primary">Admin</span>
        <p class="text-muted-foreground text-xs">Can manage your workspace</p>
      </div>
    </Select.Item>
    <Select.Item value="Member">
      <div class="flex flex-col justify-start gap-1 text-left">
        <span class="text-primary">Member</span>
        <p class="text-muted-foreground text-xs">Can view your workspace</p>
      </div>
    </Select.Item>
  </Select.Content>
</Select.Root>
