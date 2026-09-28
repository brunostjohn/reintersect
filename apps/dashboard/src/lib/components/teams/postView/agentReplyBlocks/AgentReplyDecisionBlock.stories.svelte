<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AgentReplyDecisionBlock from "./AgentReplyDecisionBlock.svelte";
  import AgentReplyDecisionBlockStoryHost from "./AgentReplyDecisionBlockStoryHost.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Post view/Agent reply decision block",
    component: AgentReplyDecisionBlock,
    parameters: { layout: "centered" },
  });
</script>

<Story name="Loading" asChild>
  <AgentReplyDecisionBlockStoryHost state="loading" />
</Story>

<Story name="Error" asChild>
  <AgentReplyDecisionBlockStoryHost state="error" />
</Story>

<Story name="Unavailable" asChild>
  <AgentReplyDecisionBlockStoryHost state="unavailable" />
</Story>

<Story name="Drafting queued" asChild>
  <AgentReplyDecisionBlockStoryHost state="queued" />
</Story>

<Story name="Drafting gathering" asChild>
  <AgentReplyDecisionBlockStoryHost state="gathering" />
</Story>

<Story name="Drafting extracting" asChild>
  <AgentReplyDecisionBlockStoryHost state="extracting" />
</Story>

<Story name="Drafting composing" asChild>
  <AgentReplyDecisionBlockStoryHost state="composing" />
</Story>

<Story name="Drafting publishing" asChild>
  <AgentReplyDecisionBlockStoryHost state="publishing" />
</Story>

<Story name="Published, decision loading" asChild>
  <AgentReplyDecisionBlockStoryHost state="publishedLoading" />
</Story>

<Story name="Asked by the viewer" asChild>
  <AgentReplyDecisionBlockStoryHost state="extracting" askedByViewer />
</Story>

<Story name="Asked by someone else" asChild>
  <AgentReplyDecisionBlockStoryHost state="extracting" />
</Story>

<Story name="Not live" asChild>
  <AgentReplyDecisionBlockStoryHost state="composing" live={false} />
</Story>

<Story name="Published and current" asChild>
  <AgentReplyDecisionBlockStoryHost state="published" />
</Story>

<Story name="Published but superseded" asChild>
  <AgentReplyDecisionBlockStoryHost state="publishedSuperseded" />
</Story>

<Story name="Published but removed" asChild>
  <AgentReplyDecisionBlockStoryHost state="publishedRemoved" />
</Story>

<Story name="Not enough, with a reason" asChild>
  <AgentReplyDecisionBlockStoryHost state="insufficient" />
</Story>

<Story name="Not enough, generic reason" asChild>
  <AgentReplyDecisionBlockStoryHost state="insufficientGeneric" />
</Story>

<Story name="Failed" asChild>
  <AgentReplyDecisionBlockStoryHost state="failed" />
</Story>

<Story name="Replaced" asChild>
  <AgentReplyDecisionBlockStoryHost state="superseded" />
</Story>

<Story name="Cancelled" asChild>
  <AgentReplyDecisionBlockStoryHost state="cancelled" />
</Story>

<Story name="Cancelled, still the latest run" asChild>
  <AgentReplyDecisionBlockStoryHost state="cancelledStillLatest" />
</Story>

<Story name="Narrow drafting" asChild>
  <AgentReplyDecisionBlockStoryHost state="extracting" narrow />
</Story>

<Story name="Narrow published" asChild>
  <AgentReplyDecisionBlockStoryHost state="published" narrow />
</Story>

<Story name="Narrow not enough" asChild>
  <AgentReplyDecisionBlockStoryHost state="insufficient" narrow />
</Story>
