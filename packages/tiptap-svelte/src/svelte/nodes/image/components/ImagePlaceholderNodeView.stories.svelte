<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ImagePlaceholderNodeViewStoryHarness from "./ImagePlaceholderNodeViewStoryHarness.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/Image Placeholder Node View",
    component: ImagePlaceholderNodeViewStoryHarness,
  });
</script>

<Story name="Uploading" args={{ mode: "uploading" }} />
<Story name="Error" args={{ mode: "error" }} />
<Story name="Empty" args={{ mode: "empty" }} />
<Story name="Populated" args={{ mode: "populated" }} />
