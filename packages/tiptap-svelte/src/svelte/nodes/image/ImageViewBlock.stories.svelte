<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ImageViewBlockStoryHarness from "./ImageViewBlockStoryHarness.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/Image View Block",
    component: ImageViewBlockStoryHarness,
  });
</script>

<Story name="Loading" args={{ mode: "loading" }} />
<Story name="Error" args={{ mode: "error" }} />
<Story name="Empty" args={{ mode: "empty" }} />
<Story name="Populated" args={{ mode: "populated" }} />
