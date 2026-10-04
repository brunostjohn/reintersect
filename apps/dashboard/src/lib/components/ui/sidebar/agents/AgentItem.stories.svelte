<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AgentItemPlayground from "./AgentItemPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Sidebar/Agent conversations",
    component: AgentItemPlayground,
  });
</script>

<Story name="Agent started, teammate replied, and read" />

<Story
  name="Mobile action drawers"
  globals={{ viewport: { value: "mobile1", isRotated: false } }}
/>

<Story name="Light mode" parameters={{ darkMode: { current: "light" } }} />

<Story name="Dark mode" parameters={{ darkMode: { current: "dark" } }} />
