<script lang="ts" module>
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ReintersectMark from "./ReintersectMark.svelte";
  import ReintersectMarkAvatar from "./ReintersectMarkAvatar.svelte";

  const { Story } = defineMeta({
    title: "UI/ReintersectMark",
    component: ReintersectMarkAvatar,
    tags: ["autodocs"],
    args: { label: "Reintersect", class: "size-10" },
  });

  const SIZES = ["size-3.5", "size-6", "size-10"];

  const SURFACES = [
    { name: "Page", ground: "", surface: "" },
    { name: "Thread", ground: "", surface: "bg-muted/50" },
    { name: "Dark page", ground: "dark", surface: "" },
    { name: "Dark thread", ground: "dark", surface: "bg-muted/50" },
  ];
</script>

{#snippet sizes()}
  <div class="flex items-center gap-4">
    {#each SIZES as size (size)}
      <ReintersectMark class={size} />
    {/each}
    {#each SIZES as size (size)}
      <ReintersectMarkAvatar class={size} label="Reintersect" />
    {/each}
  </div>
{/snippet}

<Story name="Playground" />

<Story name="Sizes and surfaces">
  <div class="flex flex-col gap-4">
    {#each SURFACES as surface (surface.name)}
      <div class={[surface.ground, "bg-background text-foreground rounded-lg"]}>
        <div class={[surface.surface, "flex items-center gap-6 rounded-lg p-4"]}>
          <span class="text-muted-foreground w-24 text-[13px]">{surface.name}</span>
          {@render sizes()}
        </div>
      </div>
    {/each}
  </div>
</Story>
