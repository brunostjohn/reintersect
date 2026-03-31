<script lang="ts">
  import type { queries } from "@reintersect/backend/zero";
  import type { QueryResultType } from "@reintersect/database/zero";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import User from "@lucide/svelte/icons/user";
  import { Avatar, Command } from "@reintersect/ui";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { wrapApollo } from "$lib/utils";

  interface Props {
    item: NonNullable<QueryResultType<typeof queries.searches>>[number];
  }

  const { item }: Props = $props();

  const handleMemberSelect = (memberId: string) => {
    goto(resolve(`/people/${memberId}`));
  };
</script>

<Command.Item
  value={item.selectedMember!.id}
  onSelect={() => handleMemberSelect(item.selectedMember!.id)}
>
  <div class="flex items-center gap-1 text-muted-foreground">
    <User class="aspect-square h-full max-h-3 w-full max-w-3" />
    People
  </div>
  <ChevronRight class="size-4 text-muted-foreground" />
  <div class="flex items-center gap-1">
    <Avatar.Root class="size-5">
      <Avatar.Image src={wrapApollo(item.selectedMember?.user?.image)} />
      <Avatar.Fallback class="text-[0.5rem]">
        {item.selectedMember?.user?.firstName
          ?.charAt(0)
          .toUpperCase()}{item.selectedMember?.user?.lastName?.charAt(0).toUpperCase()}
      </Avatar.Fallback>
    </Avatar.Root>
    <p>{item.selectedMember?.user?.firstName} {item.selectedMember?.user?.lastName}</p>
  </div>
</Command.Item>
