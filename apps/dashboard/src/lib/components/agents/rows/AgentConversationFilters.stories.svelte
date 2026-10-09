<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AgentConversationFiltersPlayground from "./AgentConversationFiltersPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Conversation filters",
    component: AgentConversationFiltersPlayground,
    parameters: { layout: "padded" },
  });
</script>

<Story name="Counts loading" args={{ scenario: "loading" }} />

<Story name="Counts failed" args={{ scenario: "error" }} />

<Story name="Nothing to count" args={{ scenario: "empty" }} />

<Story name="With counts" args={{ scenario: "populated" }} />

<Story name="Archived selected" args={{ scenario: "populated", filter: "archived" }} />
