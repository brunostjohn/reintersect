<script lang="ts">
  import { cn, Select } from "@reintersect/ui";
  import { LoaderCircle } from "@reintersect/ui/icons";
  import { useSession } from "$lib/hooks";
  import { useZero } from "$lib/components/zero";
  import { toast } from "svelte-sonner";
  import { dev } from "$app/environment";

  interface Props {
    value: "Owner" | "Admin" | "Member";
    id: string;
    teamMemberId: string;
    slug: string;
    limit: number;
    page: number;
  }

  const { value, id, teamMemberId, slug, limit, page }: Props = $props();

  const session = useSession();
  const { member } = $derived(session);
  const isMe = $derived(member?.id === id);

  const z = useZero();
  let isUpdating = $state(false);

  const handleValueChange = async (newRole: string) => {
    if (isUpdating) return;

    isUpdating = true;
    try {
      const memberUpdateRole = z.current.mutate.teamMember.updateRole({
        teamSlug: slug,
        memberId: id,
        role: newRole as "Admin" | "Member",
      });

      await memberUpdateRole.client;
      await memberUpdateRole.server;

      toast.success("Role updated successfully");
    } catch (error) {
      if (dev) {
        console.error("Failed to update role:", error);
      }
      toast.error("Failed to update role", {
        description: "Please try again later.",
      });
    } finally {
      isUpdating = false;
    }
  };
</script>

<Select.Root
  onValueChange={handleValueChange}
  disabled={isMe || value === "Owner" || isUpdating}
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
          "opacity-0": !isUpdating,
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
