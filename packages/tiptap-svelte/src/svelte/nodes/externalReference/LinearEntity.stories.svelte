<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import LinearEntityStoryHarness from "./LinearEntityStoryHarness.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/Linear/Project and Cycle",
    component: LinearEntityStoryHarness,
  });
</script>

<Story name="Project" args={{ entity: "project" }} />
<Story name="Project placeholder" args={{ entity: "project", mode: "placeholder" }} />
<Story name="Project fetching" args={{ entity: "project", mode: "fetching" }} />
<Story name="Project removed" args={{ entity: "project", mode: "removed" }} />
<Story name="Cycle" args={{ entity: "cycle" }} />
<Story name="Cycle placeholder" args={{ entity: "cycle", mode: "placeholder" }} />
<Story name="Cycle fetching" args={{ entity: "cycle", mode: "fetching" }} />
