<script lang="ts" module>
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import RollingNumber from "./RollingNumber.svelte";

  const { Story } = defineMeta({
    title: "UI/RollingNumber",
    component: RollingNumber,
    tags: ["autodocs"],
    args: { value: 3 },
  });
</script>

<script lang="ts">
  let count = $state(8);
</script>

{#snippet counter(animate: boolean)}
  <div class="flex items-center gap-3 text-sm">
    <button type="button" class="rounded-md border px-2 py-1" onclick={() => (count -= 1)}>
      Decrement
    </button>
    <span class="text-muted-foreground">
      Viewed <RollingNumber value={count} {animate} /> pages from report.pdf
    </span>
    <button type="button" class="rounded-md border px-2 py-1" onclick={() => (count += 1)}>
      Increment
    </button>
  </div>
{/snippet}

<Story name="Default" />

<Story name="Increment" asChild> {@render counter(true)} </Story>

<Story name="Decrement" asChild>
  <div class="text-sm">
    <button
      type="button"
      class="rounded-md border px-2 py-1"
      onclick={() => (count = Math.max(0, count - 3))}
    >
      Remove three
    </button>
    <RollingNumber value={count} />
  </div>
</Story>

<Story name="ReducedMotion" asChild> {@render counter(false)} </Story>
