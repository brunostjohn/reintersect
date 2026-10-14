<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import MovedPanePlayground from "./MovedPanePlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/DMs/Move/Moved messages in the pane",
    component: MovedPanePlayground,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Two days in one block, dark" args={{ theme: "dark" }} />

<Story name="Two days in one block, light" args={{ theme: "light" }} />
