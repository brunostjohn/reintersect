<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import MdxImage from "./MdxImage.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/MDX/Image",
    component: MdxImage,
  });

  const BLURHASH = "LEHV6nWB2yk8pyo0adR*.7kCMdnj";
</script>

{#snippet frame(props: Record<string, unknown>)}
  <div class="bg-background mx-auto max-w-2xl rounded-xl p-4">
    <MdxImage {props} />
  </div>
{/snippet}

<Story name="Loading" asChild>
  {@render frame({
    assetId: "storyloadingupload",
    title: "landscape.png",
    alt: "A mountain landscape",
    width: 960,
    height: 540,
    blurhash: BLURHASH,
  })}
</Story>

<Story name="Error" asChild>
  {@render frame({
    src: "https://images.invalid/missing.png",
    alt: "A missing image",
    width: 960,
    height: 540,
  })}
</Story>

<Story name="Empty" asChild> {@render frame({ alt: "No source" })} </Story>

<Story name="Populated" asChild>
  {@render frame({
    src: "https://picsum.photos/seed/hero/1200/800",
    alt: "Hero draft",
    width: 1200,
    height: 800,
  })}
</Story>
