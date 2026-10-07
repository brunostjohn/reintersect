<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import MainAgentMessagePlayground from "./MainAgentMessagePlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Claude Code and Codex/From the main agent",
    component: MainAgentMessagePlayground,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Brief, then the subagent replies" args={{ scene: "brief" }} />

<Story name="Follow-up mid-conversation" args={{ scene: "followUp" }} />

<Story name="Long brief" args={{ scene: "long" }} />

<Story name="Empty message" args={{ scene: "empty" }} />

<Story name="Unmarked text, for contrast" args={{ scene: "unmarked" }} />
