<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AgentReplyRunBlock from "./AgentReplyRunBlock.svelte";
  import AgentReplyRunBlockStoryHost from "./AgentReplyRunBlockStoryHost.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Post view/Agent reply run block",
    component: AgentReplyRunBlock,
    parameters: { layout: "centered" },
  });
</script>

<Story name="Loading" asChild>
  <AgentReplyRunBlockStoryHost state="loading" />
</Story>

<Story name="Error" asChild>
  <AgentReplyRunBlockStoryHost state="error" />
</Story>

<Story name="Unavailable" asChild>
  <AgentReplyRunBlockStoryHost state="unavailable" />
</Story>

<Story name="Conversation unavailable" asChild>
  <AgentReplyRunBlockStoryHost state="postUnavailable" />
</Story>

<Story name="Queued" asChild>
  <AgentReplyRunBlockStoryHost state="queued" />
</Story>

<Story name="Running" asChild>
  <AgentReplyRunBlockStoryHost state="running" live={false} />
</Story>

<Story name="Awaiting input" asChild>
  <AgentReplyRunBlockStoryHost state="awaiting" />
</Story>

<Story name="Settled" asChild>
  <AgentReplyRunBlockStoryHost state="settled" />
</Story>

<Story name="Failed" asChild>
  <AgentReplyRunBlockStoryHost state="failed" />
</Story>

<Story name="Long title" asChild>
  <AgentReplyRunBlockStoryHost state="longTitle" />
</Story>

<Story name="Long outcome" asChild>
  <AgentReplyRunBlockStoryHost state="longOutcome" />
</Story>

<Story name="Narrow running" asChild>
  <AgentReplyRunBlockStoryHost state="running" live={false} narrow />
</Story>

<Story name="Narrow settled" asChild>
  <AgentReplyRunBlockStoryHost state="longOutcome" narrow />
</Story>
