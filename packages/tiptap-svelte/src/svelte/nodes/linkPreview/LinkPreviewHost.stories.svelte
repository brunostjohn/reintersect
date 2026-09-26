<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import LinkPreviewStoryHarness from "./LinkPreviewStoryHarness.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/Links/Hover Preview",
    component: LinkPreviewStoryHarness,
  });
</script>

<Story name="Populated" args={{ mode: "populated" }} />
<Story name="Loading" args={{ mode: "loading" }} />
<Story name="Error" args={{ mode: "error" }} />
<Story name="Empty" args={{ mode: "empty" }} />
