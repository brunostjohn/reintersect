<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AgentReplyRunBlockStoryHost from "$lib/components/teams/postView/agentReplyBlocks/AgentReplyRunBlockStoryHost.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Post view/Agent run card",
    parameters: { layout: "centered" },
  });
</script>

<Story name="Loading">
  <AgentReplyRunBlockStoryHost state="loading" live={false} />
</Story>

<Story name="Error">
  <AgentReplyRunBlockStoryHost state="error" live={false} />
</Story>

<Story name="Empty">
  <AgentReplyRunBlockStoryHost state="unavailable" live={false} />
</Story>

<Story name="Running">
  <AgentReplyRunBlockStoryHost state="running" live={false} />
</Story>

<Story name="Settled">
  <AgentReplyRunBlockStoryHost state="settled" live={false} />
</Story>

<Story name="Narrow">
  <AgentReplyRunBlockStoryHost state="settled" live={false} narrow />
</Story>

<Story name="Claude Code run">
  <AgentReplyRunBlockStoryHost state="settled" live={false} agent="claudeCode" />
</Story>

<Story name="Codex run">
  <AgentReplyRunBlockStoryHost state="running" live={false} agent="codex" />
</Story>

<Story name="Claude Code run, narrow">
  <AgentReplyRunBlockStoryHost state="settled" live={false} agent="claudeCode" narrow />
</Story>
