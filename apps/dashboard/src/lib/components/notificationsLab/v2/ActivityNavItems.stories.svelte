<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import SidebarPlayground from "./SidebarPlayground.svelte";

  const { Story } = defineMeta({
    title: "Lab/Notifications/v2/Sidebar",
    component: SidebarPlayground,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Home and Activity, dark" args={{ theme: "dark" }} />

<Story name="Home and Activity, light" args={{ theme: "light" }} />
