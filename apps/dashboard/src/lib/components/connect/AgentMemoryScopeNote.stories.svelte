<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AgentMemoryScopePlayground from "./AgentMemoryScopePlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Connect/Agent memory note",
    component: AgentMemoryScopePlayground,
  });
</script>

<Story name="Slack connection" args={{ state: "slack" }} />
<Story name="Reintersect connection" args={{ state: "reintersect" }} />
<Story name="Disconnected hides the note" args={{ state: "disconnected" }} />
<Story name="Loading hides the note" args={{ state: "loading" }} />
<Story name="Error hides the note" args={{ state: "error" }} />
<Story name="Not connected hides the note" args={{ state: "empty" }} />
