<script lang="ts">
  import type { queries } from "@reintersect/backend/zero";
  import type { QueryResultType } from "@reintersect/database/zero";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import Circle from "@lucide/svelte/icons/circle";
  import { Command } from "@reintersect/ui";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";

  interface Props {
    item: NonNullable<QueryResultType<typeof queries.searches>>[number];
  }

  const { item }: Props = $props();

  const handleCircleSelect = (slug?: string) => {
    if (!slug) return;

    goto(resolve(`/circles/${slug}`));
  };
</script>

{#if item.selectedCircle}
  <Command.Item
    value={item.selectedCircle.id}
    onSelect={() => handleCircleSelect(item.selectedCircle!.slug)}
    class="gap-1"
  >
    <div class="flex items-center gap-1 text-muted-foreground">
      <Circle class="aspect-square h-full max-h-3 w-full max-w-3" />
      Circles
    </div>
    <ChevronRight class="size-4 text-muted-foreground" />
    <div class="flex items-center gap-1">
      <p>{item.selectedCircle.emoji}</p>
      <p>{item.selectedCircle.name}</p>
    </div>
  </Command.Item>
{/if}
