<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AgentReplyChatBlock from "./AgentReplyChatBlock.svelte";
  import AgentReplyChatBlockStoryHost from "./AgentReplyChatBlockStoryHost.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Post view/Agent reply chat block",
    component: AgentReplyChatBlock,
    parameters: { layout: "centered" },
  });
</script>

<Story name="Loading" asChild>
  <AgentReplyChatBlockStoryHost state="loading" />
</Story>

<Story name="Populated" asChild>
  <AgentReplyChatBlockStoryHost state="populated" />
</Story>

<Story name="Started by you" asChild>
  <AgentReplyChatBlockStoryHost state="populated" viewerMemberId="member-maya" />
</Story>

<Story name="Replying" asChild>
  <AgentReplyChatBlockStoryHost state="replying" />
</Story>

<Story name="Replying static" asChild>
  <AgentReplyChatBlockStoryHost state="replying" live={false} />
</Story>

<Story name="No summary" asChild>
  <AgentReplyChatBlockStoryHost state="noSummary" />
</Story>

<Story name="Unavailable" asChild>
  <AgentReplyChatBlockStoryHost state="unavailable" />
</Story>

<Story name="Error" asChild>
  <AgentReplyChatBlockStoryHost state="error" />
</Story>

<Story name="Fallback" asChild>
  <AgentReplyChatBlockStoryHost state="fallback" />
</Story>

<Story name="Long title" asChild>
  <AgentReplyChatBlockStoryHost state="longTitle" />
</Story>

<Story name="Narrow" asChild>
  <AgentReplyChatBlockStoryHost state="populated" narrow />
</Story>

<Story name="Narrow replying" asChild>
  <AgentReplyChatBlockStoryHost state="replying" narrow />
</Story>

<Story name="Narrow long title" asChild>
  <AgentReplyChatBlockStoryHost state="longTitle" narrow />
</Story>
