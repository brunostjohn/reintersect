<script module lang="ts">
  import DiscordGlyph from "@reintersect/connect-svelte/components/DiscordGlyph";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import SlackGlyph from "./SlackGlyph.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Chat import/Brand glyphs",
  });

  const SIZES = ["size-3.5", "size-4", "size-6", "size-10"] as const;
</script>

<Story asChild name="Monochrome">
  <div class="flex flex-col gap-4 bg-background p-6 text-foreground">
    {#each SIZES as size (size)}
      <div class="flex items-center gap-4">
        <SlackGlyph class={size} />
        <DiscordGlyph class={size} />
        <span class="text-xs text-muted-foreground">{size}</span>
      </div>
    {/each}
  </div>
</Story>

<Story asChild name="In a step disc">
  <div class="flex items-center gap-3 bg-background p-6 text-foreground">
    <span class="flex size-9 items-center justify-center rounded-full bg-muted text-foreground">
      <SlackGlyph class="size-4" />
    </span>
    <span class="flex size-9 items-center justify-center rounded-full bg-muted text-foreground">
      <DiscordGlyph class="size-4" />
    </span>
  </div>
</Story>
