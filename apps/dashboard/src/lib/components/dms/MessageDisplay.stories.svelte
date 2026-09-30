<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import MessageDisplayPlayground from "./MessageDisplayPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/DMs/Message display",
    component: MessageDisplayPlayground,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Loading" args={{ state: "loading" }} />
<Story name="Error" args={{ state: "error" }} />
<Story name="Empty" args={{ state: "empty" }} />
<Story name="Populated, scroll up for latest button" args={{ state: "populated" }} />
