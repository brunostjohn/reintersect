<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ImageRendererStoryHarness from "./ImageRendererStoryHarness.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/Interactive Image",
    component: ImageRendererStoryHarness,
  });
</script>

<Story name="Loading" args={{ mode: "loading", renderer: "interactive" }} />
<Story name="Error" args={{ mode: "error", renderer: "interactive" }} />
<Story name="Empty" args={{ mode: "empty", renderer: "interactive" }} />
<Story name="Populated" args={{ mode: "populated", renderer: "interactive" }} />
<Story name="Uploaded via media adapter" args={{ mode: "uploaded", renderer: "interactive" }} />
