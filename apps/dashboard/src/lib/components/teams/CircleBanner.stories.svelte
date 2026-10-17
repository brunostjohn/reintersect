<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { STORY_BANNERS } from "$lib/components/identity/profileStoryFixtures";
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
    <CircleBanner {image} {slug} sizes="(max-width: 752px) calc(100vw - 32px), 720px" />
  </div>
{/snippet}

<Story name="Empty" asChild> {@render frame(null, "design-systems")} </Story>

<Story name="Populated" asChild>
  {@render frame("storybook/banners/design-systems.png", "design-systems")}
</Story>

<Story name="Error" asChild>
  {@render frame("storybook/banners/missing.png", "design-systems")}
</Story>

<Story name="Direct image" asChild>
  {@render frame(STORY_BANNERS.teal.image, "design-systems")}
</Story>

<Story name="Compact slot" asChild>
  <div class="aspect-[3/1] w-[296px] max-w-full overflow-hidden rounded-lg">
    <CircleBanner
      image="storybook/banners/design-systems.png"
      slug="design-systems"
      sizes="296px"
    />
  </div>
</Story>
