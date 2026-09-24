<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AgentConversationSearchPlayground from "./AgentConversationSearchPlayground.svelte";
  import AgentConversationSearchResults from "./AgentConversationSearchResults.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Conversation search",
    component: AgentConversationSearchResults,
    parameters: { layout: "padded" },
  });

  const noop = () => undefined;

  const matches = [
    { id: "conversation-1", title: "Pricing rethink" },
    { id: "conversation-2", title: "Churn review" },
  ];
</script>

<Story asChild name="Loading">
  <AgentConversationSearchPlayground state="loading">
    <AgentConversationSearchResults
      ids={["conversation-1"]}
      query="pricing"
      searching
      failed={false}
      onRetry={noop}
    />
  </AgentConversationSearchPlayground>
</Story>

<Story asChild name="Error">
  <AgentConversationSearchPlayground state="error">
    <AgentConversationSearchResults
      ids={[]}
      query="pricing"
      searching={false}
      failed
      onRetry={noop}
    />
  </AgentConversationSearchPlayground>
</Story>

<Story asChild name="Empty">
  <AgentConversationSearchPlayground>
    <AgentConversationSearchResults
      ids={[]}
      query="nothing here"
      searching={false}
      failed={false}
      onRetry={noop}
    />
  </AgentConversationSearchPlayground>
</Story>

<Story asChild name="Populated">
  <AgentConversationSearchPlayground conversations={matches}>
    <AgentConversationSearchResults
      ids={matches.map(({ id }) => id)}
      query="pricing"
      searching={false}
      failed={false}
      onRetry={noop}
    />
  </AgentConversationSearchPlayground>
</Story>
