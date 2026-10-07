<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AgentMessageListPlayground from "./AgentMessageListPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Agent message list",
    component: AgentMessageListPlayground,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Loading" args={{ state: "loading" }} />
<Story name="Empty" args={{ state: "empty" }} />
<Story name="Error" args={{ state: "error" }} />
<Story name="Populated" />
