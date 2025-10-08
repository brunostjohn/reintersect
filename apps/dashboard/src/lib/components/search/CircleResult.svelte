<script lang="ts">
  import { Command } from "@reintersect/ui";
  import { Circle, ChevronRight } from "@reintersect/ui/icons";
  import { type Search } from "@reintersect/backend/zeroSchema";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";

  interface Props {
    item: Search[number];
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
    <div class="text-muted-foreground flex items-center gap-1">
      <Circle class="aspect-square h-full max-h-3 w-full max-w-3" />
      Circles
    </div>
    <ChevronRight class="text-muted-foreground size-4" />
    <div class="flex items-center gap-1">
      <p>{item.selectedCircle.emoji}</p>
      <p>{item.selectedCircle.name}</p>
    </div>
  </Command.Item>
{/if}
