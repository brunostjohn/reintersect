<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import ActivityNavItems from "./ActivityNavItems.svelte";

  interface Props {
    theme?: StoryTheme;
  }

  const { theme }: Props = $props();

  const CASES = [
    { label: "On Home, nine things need you", needsYou: 9, active: "home" as const },
    { label: "On Activity", needsYou: 9, active: "activity" as const },
    { label: "Thirty need you, capped", needsYou: 30, active: "home" as const },
    { label: "Nothing needs you: no number anywhere", needsYou: 0, active: "home" as const },
  ];
</script>

<PrimitiveStoryFrame {theme} width="main" class="mx-auto">
  <div class="grid gap-6 px-4 sm:grid-cols-2">
    {#each CASES as item (item.label)}
      <div class="flex flex-col gap-1.5">
        <p class="text-[11px] font-medium text-muted-foreground">{item.label}</p>
        <div class="w-72 rounded-xl border border-border/70 bg-background p-2">
          <ActivityNavItems needsYou={item.needsYou} active={item.active} />
        </div>
      </div>
    {/each}
  </div>
</PrimitiveStoryFrame>
