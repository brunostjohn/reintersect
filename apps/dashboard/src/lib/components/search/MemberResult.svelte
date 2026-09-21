<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import User from "@lucide/svelte/icons/user";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { Command } from "@reintersect/ui";
  import { goto, preloadCode } from "$app/navigation";
  import { resolve } from "$app/paths";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import PersonPrefetches from "$lib/prefetches/PersonPrefetches.svelte";
  import { usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";

  interface Props {
    item: NonNullable<QueryResultType<typeof queries.searches>>[number];
  }

  const { item }: Props = $props();

  const handleMemberSelect = (memberId: string) => {
    goto(resolve(`/people/${memberId}`));
  };

  const prefetchIntent = usePrefetchIntent(() => {
    void preloadCode(resolve(`/people/${item.selectedMember!.id}`));
  });
</script>

{#if prefetchIntent.active}
  <PersonPrefetches id={item.selectedMember!.id} />
{/if}

<Command.Item
  value={item.selectedMember!.id}
  onSelect={() => handleMemberSelect(item.selectedMember!.id)}
  {@attach prefetchIntent.attach}
>
  <div class="flex items-center gap-1 text-muted-foreground">
    <User class="aspect-square h-full max-h-3 w-full max-w-3" />
    People
  </div>
  <ChevronRight class="size-4 text-muted-foreground" />
  <div class="flex items-center gap-1">
    <AvatarWrapper
      memberId={item.selectedMember!.id}
      user={item.selectedMember?.user ?? null}
      class="size-5"
    />
    <p>{userDisplayName(item.selectedMember?.user)}</p>
  </div>
</Command.Item>
