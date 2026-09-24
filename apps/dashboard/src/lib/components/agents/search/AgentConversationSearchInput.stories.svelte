<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AgentConversationSearchInput from "./AgentConversationSearchInput.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Conversation search input",
    component: AgentConversationSearchInput,
    parameters: { layout: "padded" },
  });
</script>

<Story name="Empty" args={{ value: "", placeholder: "Search agents", searching: false }} />

<Story
  name="Searching"
  args={{ value: "pricing", placeholder: "Search agents", searching: true }}
/>

<Story
  name="Populated"
  args={{ value: "pricing rethink", placeholder: "Search agents", searching: false }}
/>
