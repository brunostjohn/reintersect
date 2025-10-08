<script lang="ts">
  import { type Search } from "@reintersect/backend/zeroSchema";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { Command } from "@reintersect/ui";
  import { User, ChevronRight } from "@reintersect/ui/icons";
  import { Avatar } from "@reintersect/ui";
  import { wrapApollo } from "$lib/utils";

  interface Props {
    item: Search[number];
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
  <div class="text-muted-foreground flex items-center gap-1">
    <User class="aspect-square h-full max-h-3 w-full max-w-3" />
    People
  </div>
  <ChevronRight class="text-muted-foreground size-4" />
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
