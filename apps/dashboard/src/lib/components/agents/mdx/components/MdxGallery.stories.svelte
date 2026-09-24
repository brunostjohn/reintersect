<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import MdxGallery from "./MdxGallery.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/MDX/Gallery",
    component: MdxGallery,
  });

  const BLURHASH = "LEHV6nWB2yk8pyo0adR*.7kCMdnj";

  const imageToken = (attributes: Record<string, unknown>) => ({
    type: "mdx",
    tagName: "Image",
    attributes,
  });

  const LOADING = [
    imageToken({
      assetId: "storyloadingone",
      title: "one.png",
      alt: "Pending upload one",
      blurhash: BLURHASH,
    }),
    imageToken({ assetId: "storyloadingtwo", title: "two.png", alt: "Pending upload two" }),
  ];

  const ERROR = [
    imageToken({ src: "https://images.invalid/one.png", alt: "Missing one" }),
    imageToken({ src: "https://picsum.photos/seed/a/800/600", alt: "Desk A" }),
  ];

  const EMPTY = [
    imageToken({ alt: "No source" }),
    imageToken({ src: "http://insecure.example/c.jpg" }),
  ];

  const POPULATED = ["a", "b", "c", "d", "e"].map((seed) =>
    imageToken({
      src: `https://picsum.photos/seed/${seed}/800/600`,
      alt: `Desk ${seed.toUpperCase()}`,
      width: 800,
      height: 600,
    }),
  );
</script>

{#snippet frame(tokens: readonly unknown[])}
  <div class="bg-background mx-auto max-w-2xl rounded-xl p-4">
    <MdxGallery props={{}} token={{ tokens }} />
  </div>
{/snippet}

<Story name="Loading" asChild> {@render frame(LOADING)} </Story>

<Story name="Error" asChild> {@render frame(ERROR)} </Story>

<Story name="Empty" asChild> {@render frame(EMPTY)} </Story>

<Story name="Populated" asChild> {@render frame(POPULATED)} </Story>
