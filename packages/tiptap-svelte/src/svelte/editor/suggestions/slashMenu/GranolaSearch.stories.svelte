<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import GranolaSearchStoryHarness from "./GranolaSearchStoryHarness.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/Granola/Note Search",
    component: GranolaSearchStoryHarness,
  });
</script>

<Story name="Results" args={{ mode: "results" }} />
<Story name="No matches" args={{ mode: "empty" }} />
<Story name="Nothing synced yet" args={{ mode: "noNotes" }} />
