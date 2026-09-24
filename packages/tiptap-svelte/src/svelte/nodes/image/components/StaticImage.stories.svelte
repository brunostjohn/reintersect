<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ImageRendererStoryHarness from "./ImageRendererStoryHarness.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/Static Image",
    component: ImageRendererStoryHarness,
  });
</script>

<Story name="Loading" args={{ mode: "loading", renderer: "static" }} />
<Story name="Error" args={{ mode: "error", renderer: "static" }} />
<Story name="Empty" args={{ mode: "empty", renderer: "static" }} />
<Story name="Populated" args={{ mode: "populated", renderer: "static" }} />
