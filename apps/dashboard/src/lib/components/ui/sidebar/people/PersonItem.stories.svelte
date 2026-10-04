<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import PersonItemPlayground from "./PersonItemPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Sidebar/Person actions",
    component: PersonItemPlayground,
  });
</script>

<Story name="Person without conversation history" />

<Story name="Mobile action drawer" globals={{ viewport: { value: "mobile1", isRotated: false } }} />
