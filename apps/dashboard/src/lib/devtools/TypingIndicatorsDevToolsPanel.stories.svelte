<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import TypingIndicatorsDevToolsPlayground from "./TypingIndicatorsDevToolsPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Dev tools/Typing indicators",
    component: TypingIndicatorsDevToolsPlayground,
  });
</script>

<Story name="Populated" args={{ state: "populated" }} />
<Story name="Loading" args={{ state: "loading" }} />
<Story name="Error" args={{ state: "error" }} />
<Story name="Empty" args={{ state: "empty" }} />
