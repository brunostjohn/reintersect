<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { STORY_BANNERS } from "$lib/components/identity/profileStoryFixtures";
  import CircleBannerStrip from "./CircleBannerStrip.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circles/Banner strip",
    component: CircleBannerStrip,
  });
</script>

{#snippet frame(image: string)}
  <div class="w-[296px] max-w-full">
    <CircleBannerStrip
      {image}
      sizes="(max-width: 328px) calc(100vw - 32px), 296px"
      class="rounded-lg"
    />
  </div>
{/snippet}

<Story name="Empty" asChild> {@render frame("")} </Story>

<Story name="Populated" asChild> {@render frame("storybook/banners/design-systems.png")} </Story>

<Story name="Error" asChild> {@render frame("storybook/banners/missing.png")} </Story>

<Story name="Direct image" asChild> {@render frame(STORY_BANNERS.teal.image)} </Story>

<Story name="Wide panel" asChild>
  <div class="w-[640px] max-w-full">
    <CircleBannerStrip
      image={STORY_BANNERS.teal.image}
      sizes="(max-width: 672px) calc(100vw - 32px), 640px"
      class="rounded-lg"
    />
  </div>
</Story>
