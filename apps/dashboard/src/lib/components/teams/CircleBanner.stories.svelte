<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import CircleBanner from "./CircleBanner.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circles/Circle banner",
    component: CircleBanner,
  });
</script>

{#snippet frame(image: string | null, slug: string)}
  <div
    class="relative aspect-[3_/_1] w-[720px] max-w-full overflow-hidden rounded-t-lg [mask-image:linear-gradient(to_bottom,black_45%,transparent_95%)] sm:aspect-[44_/_9]"
  >
    <CircleBanner {image} {slug} />
  </div>
{/snippet}

<Story name="Empty" asChild> {@render frame(null, "design-systems")} </Story>

<Story name="Populated" asChild>
  {@render frame("storybook/banners/design-systems.png", "design-systems")}
</Story>

<Story name="Error" asChild>
  {@render frame("storybook/banners/missing.png", "design-systems")}
</Story>
