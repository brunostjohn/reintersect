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

<Story name="From a direct message, starting" asChild>
  <AgentReplyRunBlockStoryHost state="queued" origin="direct" />
</Story>

<Story name="From a direct message, running" asChild>
  <AgentReplyRunBlockStoryHost state="running" origin="direct" live={false} />
</Story>

<Story name="From a direct message, needs input" asChild>
  <AgentReplyRunBlockStoryHost state="awaiting" origin="direct" />
</Story>

<Story name="From a direct message, finished" asChild>
  <AgentReplyRunBlockStoryHost state="settled" origin="direct" />
</Story>

<Story name="From a direct message, failed" asChild>
  <AgentReplyRunBlockStoryHost state="failed" origin="direct" />
</Story>

<Story name="From a direct message, asked by the other person" asChild>
  <AgentReplyRunBlockStoryHost state="settled" origin="direct" asker="partner" />
</Story>

<Story name="From a direct message, narrow" asChild>
  <AgentReplyRunBlockStoryHost state="longOutcome" origin="direct" narrow />
</Story>

<Story name="From a direct message, no longer available" asChild>
  <AgentReplyRunBlockStoryHost state="unavailable" origin="direct" />
</Story>
